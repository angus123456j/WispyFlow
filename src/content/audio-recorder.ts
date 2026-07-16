import { mapFloatRmsToWave } from '../shared/audio-level'

const TARGET_RATE = 16_000

let mediaStream: MediaStream | null = null
let audioContext: AudioContext | null = null
let processor: ScriptProcessorNode | null = null
let buffered: Float32Array[] = []
let bufferedLength = 0
let inputRate = 48_000
let active = false
let levelListener: ((level: number) => void) | null = null
let smoothRms = 0

function mergeChunks(chunks: Float32Array[], total: number): Float32Array {
  const merged = new Float32Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.length
  }
  return merged
}

function downsample(buffer: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return buffer

  const ratio = from / to
  const length = Math.round(buffer.length / ratio)
  const result = new Float32Array(length)

  for (let i = 0; i < length; i++) {
    const start = Math.floor(i * ratio)
    const end = Math.floor((i + 1) * ratio)
    let sum = 0
    let count = 0
    for (let j = start; j < end && j < buffer.length; j++) {
      sum += buffer[j]
      count++
    }
    result[i] = count > 0 ? sum / count : 0
  }

  return result
}

function rmsOf(input: Float32Array): number {
  let sum = 0
  for (let i = 0; i < input.length; i++) {
    const s = input[i]
    sum += s * s
  }
  return Math.sqrt(sum / Math.max(1, input.length))
}

export function recordingActive(): boolean {
  return active
}

/** Seconds of audio buffered since the last drain. */
export function bufferedSeconds(): number {
  return bufferedLength / inputRate
}

/** Drive the overlay wave from live mic energy (0–~1.55 wave amp). */
export function setMicLevelListener(listener: ((level: number) => void) | null): void {
  levelListener = listener
  if (!listener) smoothRms = 0
}

/** Return buffered audio as 16 kHz PCM and clear the buffer (recording continues). */
export function drainPcm(): Float32Array {
  const merged = mergeChunks(buffered, bufferedLength)
  buffered = []
  bufferedLength = 0
  return downsample(merged, inputRate, TARGET_RATE)
}

export async function startMicCapture(): Promise<void> {
  if (active) return

  mediaStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
    },
  })

  audioContext = new AudioContext()
  inputRate = audioContext.sampleRate
  const source = audioContext.createMediaStreamSource(mediaStream)
  processor = audioContext.createScriptProcessor(4096, 1, 1)

  buffered = []
  bufferedLength = 0
  smoothRms = 0
  active = true

  processor.onaudioprocess = (event) => {
    if (!active) return
    const input = event.inputBuffer.getChannelData(0)
    buffered.push(new Float32Array(input))
    bufferedLength += input.length

    if (levelListener) {
      const rms = rmsOf(input)
      // Attack fast, release slower — reads as speech-driven, not jumpy.
      const attack = rms > smoothRms ? 0.55 : 0.18
      smoothRms = smoothRms * (1 - attack) + rms * attack
      levelListener(mapFloatRmsToWave(smoothRms))
    }
  }

  source.connect(processor)
  // Keep the graph alive without monitoring the mic through speakers.
  const mute = audioContext.createGain()
  mute.gain.value = 0
  processor.connect(mute)
  mute.connect(audioContext.destination)
}

/** Stop the mic and return any remaining buffered audio as 16 kHz PCM. */
export async function stopMicCapture(): Promise<Float32Array> {
  active = false
  smoothRms = 0
  levelListener?.(0.28)

  if (processor) {
    processor.disconnect()
    processor = null
  }

  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop())
    mediaStream = null
  }

  if (audioContext) {
    await audioContext.close()
    audioContext = null
  }

  return drainPcm()
}

export { TARGET_RATE }
