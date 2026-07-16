import { useEffect, useId, useRef } from 'react'

type Props = {
  width?: number
  height?: number
  amplitude?: number
  speed?: number
  /** Brand purple layers vs classic mono white/grey */
  palette?: 'mono' | 'purple'
  slim?: boolean
}

/**
 * Lightweight iOS9-style multi-curve wave (canvas).
 * Smoother / denser than the current SVG slider, tuned for the status pill.
 */
export function FluidCurveWave({
  width = 220,
  height = 56,
  amplitude = 1,
  speed = 0.12,
  palette = 'purple',
  /** Lower vertical excursion for a sleeker, thinner ribbon. */
  slim = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ampRef = useRef(amplitude)
  const speedRef = useRef(speed)
  const id = useId()

  useEffect(() => {
    ampRef.current = amplitude
  }, [amplitude])

  useEffect(() => {
    speedRef.current = speed
  }, [speed])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const curves =
      palette === 'mono'
        ? [
            { color: 'rgba(255,255,255,0.95)', width: 1.35, amp: 1, freq: 1, phase: 0 },
            { color: 'rgba(255,255,255,0.42)', width: 1.05, amp: 0.85, freq: 1.15, phase: 1.2 },
            { color: 'rgba(180,180,180,0.5)', width: 0.95, amp: 0.7, freq: 0.9, phase: 2.1 },
            { color: 'rgba(120,120,120,0.35)', width: 0.85, amp: 0.55, freq: 1.3, phase: 3.4 },
          ]
        : [
            { color: 'rgba(208,78,234,0.95)', width: 1.4, amp: 1, freq: 1, phase: 0 },
            { color: 'rgba(176,59,201,0.5)', width: 1.1, amp: 0.82, freq: 1.18, phase: 1.1 },
            { color: 'rgba(208,78,234,0.32)', width: 1, amp: 0.68, freq: 0.92, phase: 2.3 },
            { color: 'rgba(140,120,150,0.3)', width: 0.9, amp: 0.5, freq: 1.28, phase: 3.5 },
          ]

    // Slim ribbon stays thin at rest, but amp swings hit harder (more responsive).
    const primary = slim ? 0.22 : 0.28
    const secondary = slim ? 0.06 : 0.08
    const ampGain = slim ? 1.55 : 1.2
    const ampPower = slim ? 1.45 : 1.15

    let t = 0
    let raf = 0
    let running = true

    const draw = () => {
      if (!running) return
      t += speedRef.current
      ctx.clearRect(0, 0, width, height)
      const mid = height / 2
      // Emphasize slider changes: quiet stays calm, loud opens up more.
      const amp = Math.pow(Math.max(0, ampRef.current), ampPower) * ampGain

      for (const curve of curves) {
        ctx.beginPath()
        ctx.lineWidth = curve.width * (0.85 + Math.min(amp, 1.8) * 0.2)
        ctx.strokeStyle = curve.color
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'

        for (let x = 0; x <= width; x += 1.5) {
          const nx = x / width
          // Soft envelope so edges stay calm (sleek pill look)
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

    raf = requestAnimationFrame(draw)
    return () => {
      running = false
      cancelAnimationFrame(raf)
    }
  }, [width, height, palette, slim, id])

  return <canvas ref={canvasRef} aria-hidden />
}
