/** Map raw RMS → FluidCurveWave amplitude (quiet floor → expressive peaks). */

export function mapFloatRmsToWave(rms: number): number {
  // Mic PCM after noise suppression: silence ~0–0.01, speech ~0.02–0.2.
  const gated = Math.max(0, rms - 0.01)
  const peak = Math.min(1.55, Math.pow(gated * 14, 0.72))
  return 0.28 + peak * 0.82
}

/** Relative 0..1 chunk energy → wave amp (matched to mic visual range). */
export function mapTtsNormEnergyToWave(energy: number): number {
  const e = Math.max(0, Math.min(1, energy))
  if (e < 0.1) return 0.3 + e * 2
  // Push into the same visual range the mic uses when speaking.
  return 0.55 + Math.pow(e, 0.5) * 1.2
}
