const TARGET_RATE = 16_000

let mediaStream: MediaStream | null = null
let audioContext: AudioContext | null = null
let processor: ScriptProcessorNode | null = null
let buffered: Float32Array[] = []
let bufferedLength = 0
let inputRate = 48_000
let active = false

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

export function recordingActive(): boolean {
  return active
}

/** Seconds of audio buffered since the last drain. */
export function bufferedSeconds(): number {
  return bufferedLength / inputRate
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
  active = true

  processor.onaudioprocess = (event) => {
    if (!active) return
    const input = event.inputBuffer.getChannelData(0)
    buffered.push(new Float32Array(input))
    bufferedLength += input.length
  }

  source.connect(processor)
  processor.connect(audioContext.destination)
}

/** Stop the mic and return any remaining buffered audio as 16 kHz PCM. */
export async function stopMicCapture(): Promise<Float32Array> {
  active = false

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
