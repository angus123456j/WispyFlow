/** Vanilla port of Wave Lab E · FluidCurveWave (slim purple multi-curve). */

export type FluidWavePalette = 'purple' | 'soft' | 'grey'

export type FluidWaveHandle = {
  setAmplitude: (value: number) => void
  setSpeed: (value: number) => void
  setPalette: (palette: FluidWavePalette) => void
  setActive: (active: boolean) => void
  destroy: () => void
}

type Curve = {
  color: string
  width: number
  amp: number
  freq: number
  phase: number
}

const PURPLE_CURVES: Curve[] = [
  { color: 'rgba(208,78,234,0.95)', width: 1.4, amp: 1, freq: 1, phase: 0 },
  { color: 'rgba(176,59,201,0.5)', width: 1.1, amp: 0.82, freq: 1.18, phase: 1.1 },
  { color: 'rgba(208,78,234,0.32)', width: 1, amp: 0.68, freq: 0.92, phase: 2.3 },
  { color: 'rgba(140,120,150,0.3)', width: 0.9, amp: 0.5, freq: 1.28, phase: 3.5 },
]

/** Softer mauve for transcribing. */
const SOFT_CURVES: Curve[] = [
  { color: 'rgba(201,156,212,0.95)', width: 1.3, amp: 1, freq: 1, phase: 0 },
  { color: 'rgba(176,59,201,0.4)', width: 1.05, amp: 0.82, freq: 1.18, phase: 1.1 },
  { color: 'rgba(201,156,212,0.28)', width: 0.95, amp: 0.68, freq: 0.92, phase: 2.3 },
  { color: 'rgba(140,120,150,0.25)', width: 0.85, amp: 0.5, freq: 1.28, phase: 3.5 },
]

/** Calm grey for loading. */
const GREY_CURVES: Curve[] = [
  { color: 'rgba(217,213,204,0.95)', width: 1.3, amp: 1, freq: 1, phase: 0 },
  { color: 'rgba(180,176,168,0.45)', width: 1.05, amp: 0.82, freq: 1.18, phase: 1.1 },
  { color: 'rgba(217,213,204,0.3)', width: 0.95, amp: 0.68, freq: 0.92, phase: 2.3 },
  { color: 'rgba(160,156,148,0.28)', width: 0.85, amp: 0.5, freq: 1.28, phase: 3.5 },
]

const PALETTES: Record<FluidWavePalette, Curve[]> = {
  purple: PURPLE_CURVES,
  soft: SOFT_CURVES,
  grey: GREY_CURVES,
}

export function mountFluidWave(
  canvas: HTMLCanvasElement,
  options: {
    width?: number
    height?: number
    amplitude?: number
    speed?: number
    slim?: boolean
    palette?: FluidWavePalette
  } = {},
): FluidWaveHandle {
  const width = options.width ?? 168
  const height = options.height ?? 18
  const slim = options.slim ?? true

  let amplitude = options.amplitude ?? 1
  let speed = options.speed ?? 0.15
  let curves = PALETTES[options.palette ?? 'purple']
  let active = true

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return {
      setAmplitude: () => undefined,
      setSpeed: () => undefined,
      setPalette: () => undefined,
      setActive: () => undefined,
      destroy: () => undefined,
    }
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.floor(width * dpr)
  canvas.height = Math.floor(height * dpr)
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const primary = slim ? 0.22 : 0.28
  const secondary = slim ? 0.06 : 0.08
  const ampGain = slim ? 1.55 : 1.2
  const ampPower = slim ? 1.45 : 1.15

  let t = 0
  let raf = 0
  let running = true
  let looping = false

  const draw = () => {
    if (!running || !active) {
      looping = false
      return
    }
    looping = true
    t += speed
    ctx.clearRect(0, 0, width, height)
    const mid = height / 2
    const amp = Math.pow(Math.max(0, amplitude), ampPower) * ampGain

    for (const curve of curves) {
      ctx.beginPath()
      ctx.lineWidth = curve.width * (0.85 + Math.min(amp, 1.8) * 0.2)
      ctx.strokeStyle = curve.color
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      for (let x = 0; x <= width; x += 1.5) {
        const nx = x / width
        const envelope = Math.sin(Math.PI * nx) ** 1.25
        const y =
          mid +
          Math.sin(nx * Math.PI * 2 * curve.freq + t + curve.phase) *
            (height * primary) *
            curve.amp *
            amp *
            envelope +
          Math.sin(nx * Math.PI * 4.2 * curve.freq + t * 1.35 + curve.phase) *
            (height * secondary) *
            curve.amp *
            amp *
            envelope

        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }

    raf = requestAnimationFrame(draw)
  }

  const startLoop = () => {
    if (!running || looping) return
    raf = requestAnimationFrame(draw)
  }

  return {
    setAmplitude(value) {
      amplitude = value
    },
    setSpeed(value) {
      speed = value
    },
    setPalette(palette) {
      curves = PALETTES[palette]
    },
    setActive(next) {
      active = next
      if (next) startLoop()
      else {
        cancelAnimationFrame(raf)
        looping = false
        ctx.clearRect(0, 0, width, height)
      }
    },
    destroy() {
      running = false
      active = false
      looping = false
      cancelAnimationFrame(raf)
    },
  }
}
