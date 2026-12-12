/** Thresholds for live eval runs (S14), on the 0 to 1 scale of a run's total. */
export type EvalConfig = { minScore: number; maxDrift: number; timeouts: { case: number; run: number } }

/** The gitignored `eval-runs/baseline.json`. */
export type Baseline = { total: number; at: string }

const n = (x: number) => x.toFixed(2)

/** The baseline file's text, or `null` when it does not parse or has the wrong shape (R3-002): read as no baseline. */
export const parseBaseline = (text: string): Baseline | null => {
  try {
    const b = JSON.parse(text) as Partial<Baseline> | null
    return b && typeof b.total === 'number' && Number.isFinite(b.total) && typeof b.at === 'string' ? { total: b.total, at: b.at } : null
  } catch {
    return null
  }
}

/**
 * Pass or fail for a run's total, with a one-line before/after. Without a baseline only
 * `minScore` counts. A baseline run (`HASU_EVAL_BASELINE=1`) replaces the baseline, so it never fails on drift.
 */
export const compare = (score: number, baseline: Baseline | null, config: EvalConfig, opts: { baseline?: boolean } = {}): { ok: boolean; line: string } => {
  const parts = [`score ${n(score)}`, baseline ? `before ${n(baseline.total)}` : 'no baseline']
  let ok = true
  if (score < config.minScore) {
    ok = false
    parts.push(`under the minimum ${n(config.minScore)}`)
  }
  if (baseline && !opts.baseline) {
    const drift = baseline.total > 0 ? (baseline.total - score) / baseline.total : 0
    if (drift > config.maxDrift) {
      ok = false
      parts.push(`drift ${n(drift)} over ${n(config.maxDrift)}`)
    }
  }
  return { ok, line: parts.join(', ') }
}
