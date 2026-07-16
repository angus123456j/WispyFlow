import { useMemo, useState } from 'react'
import Siriwave from 'react-siriwave'
import { CurrentSvgWave } from './CurrentSvgWave'
import { FluidCurveWave } from './FluidCurveWave'

type VariantId =
  | 'current'
  | 'siri-ios9-mono'
  | 'siri-ios9-pill'
  | 'siri-ios-purple'
  | 'fluid-purple'
  | 'fluid-mono-dark'

const VARIANTS: {
  id: VariantId
  title: string
  blurb: string
  stage: 'cream' | 'dark'
}[] = [
  {
    id: 'current',
    title: 'A · Current SVG slider',
    blurb: 'What ships today — simple traveling sine in the cream status pill.',
    stage: 'cream',
  },
  {
    id: 'siri-ios9-mono',
    title: 'B · react-siriwave iOS9 (mono)',
    blurb: 'Classic layered Siri curves on black — closest to your reference still.',
    stage: 'dark',
  },
  {
    id: 'siri-ios9-pill',
    title: 'C · react-siriwave iOS9 in cream pill',
    blurb: 'Same engine, framed like WhispyFlow’s speaking pill (brand surface).',
    stage: 'cream',
  },
  {
    id: 'siri-ios-purple',
    title: 'D · react-siriwave iOS · purple',
    blurb: 'Single-color classic Siri curve tinted #D04EEA — sleek, less layered.',
    stage: 'cream',
  },
  {
    id: 'fluid-purple',
    title: 'E · Fluid multi-curve · purple (thin + long)',
    blurb: 'Longer ribbon, lower amplitude — sleek cream pill.',
    stage: 'cream',
  },
  {
    id: 'fluid-mono-dark',
    title: 'F · Same thin+long purple on dark',
    blurb: 'Identical proportions to E, dark frame.',
    stage: 'dark',
  },
]

export default function App() {
  const [amplitude, setAmplitude] = useState(1)
  const [speed, setSpeed] = useState(0.15)
  const [picked, setPicked] = useState<VariantId | null>(null)

  const siriSpeed = useMemo(() => Math.max(0.04, speed), [speed])

  return (
    <>
      <header>
        <h1>Wave Lab · speaking UI</h1>
        <p>
          Compare smoother Siri-style waves for WhispyFlow’s speaking state. Keep the cream +
          purple brand (and a mono dark reference). Pick a favorite — we’ll port it into the
          extension pill next.
        </p>
      </header>

      <div className="controls">
        <label>
          Amplitude
          <input
            type="range"
            min={0.35}
            max={1.6}
            step={0.05}
            value={amplitude}
            onChange={(e) => setAmplitude(Number(e.target.value))}
          />
          <span className="val">{amplitude.toFixed(2)}</span>
        </label>
        <label>
          Speed
          <input
            type="range"
            min={0.04}
            max={0.35}
            step={0.01}
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
          />
          <span className="val">{speed.toFixed(2)}</span>
        </label>
        {picked && (
          <span style={{ fontSize: 13, color: '#b03bc9', fontWeight: 650 }}>
            Picked: {picked}
          </span>
        )}
      </div>

      <div className="grid">
        {VARIANTS.map((variant) => (
          <article
            key={variant.id}
            className={`card${picked === variant.id ? ' picked' : ''}`}
          >
            <div className="card-head">
              <div>
                <h2>{variant.title}</h2>
                <p>{variant.blurb}</p>
              </div>
              <button
                type="button"
                className={`pick${picked === variant.id ? ' on' : ''}`}
                onClick={() => setPicked(variant.id)}
              >
                {picked === variant.id ? 'Selected' : 'Pick this'}
              </button>
            </div>

            <div className={`stage ${variant.stage}`}>
              {variant.id === 'current' && (
                <div className="pill-demo">
                  <CurrentSvgWave active />
                  <span className="label">Speaking…</span>
                </div>
              )}

              {variant.id === 'siri-ios9-mono' && (
                <div className="wave-box">
                  <Siriwave
                    theme="ios9"
                    autostart
                    cover
                    amplitude={amplitude}
                    speed={siriSpeed}
                    lerpSpeed={0.08}
                  />
                </div>
              )}

              {variant.id === 'siri-ios9-pill' && (
                <div className="pill-demo">
                  <div className="wave-box compact">
                    <Siriwave
                      theme="ios9"
                      autostart
                      cover
                      amplitude={amplitude * 0.9}
                      speed={siriSpeed}
                      lerpSpeed={0.08}
                    />
                  </div>
                  <span className="label">Speaking…</span>
                </div>
              )}

              {variant.id === 'siri-ios-purple' && (
                <div className="pill-demo">
                  <div className="wave-box compact">
                    <Siriwave
                      theme="ios"
                      color="#D04EEA"
                      frequency={5}
                      autostart
                      cover
                      amplitude={amplitude}
                      speed={siriSpeed}
                      lerpSpeed={0.07}
                    />
                  </div>
                  <span className="label">Speaking…</span>
                </div>
              )}

              {variant.id === 'fluid-purple' && (
                <div className="pill-demo">
                  <FluidCurveWave
                    width={168}
                    height={18}
                    amplitude={amplitude}
                    speed={speed}
                    palette="purple"
                    slim
                  />
                  <span className="label">Speaking…</span>
                </div>
              )}

              {variant.id === 'fluid-mono-dark' && (
                <div className="pill-demo dark-pill">
                  <FluidCurveWave
                    width={168}
                    height={18}
                    amplitude={amplitude}
                    speed={speed}
                    palette="purple"
                    slim
                  />
                  <span className="label">Speaking…</span>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>

      <p className="footer">
        Open <code>http://localhost:5201</code> · tweak amplitude/speed · click{' '}
        <strong>Pick this</strong> on the one that feels most natural. Tell me the letter (A–F)
        and I’ll wire it into the real speaking pill.
      </p>
    </>
  )
}
