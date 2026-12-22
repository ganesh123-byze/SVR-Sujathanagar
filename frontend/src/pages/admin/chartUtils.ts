export const PALETTE = ['#9e1b22', '#b08a3e', '#1f9d8a', '#4f5bd5', '#7a8699', '#d9822b', '#c2417f']

/** 1,25,000 -> "₹1.25L", 45,000 -> "₹45K": short labels for chart axes. */
export function compactRupees(paise: number): string {
  const r = paise / 100
  if (r >= 1e7) return `₹${+(r / 1e7).toFixed(2)}Cr`
  if (r >= 1e5) return `₹${+(r / 1e5).toFixed(2)}L`
  if (r >= 1e3) return `₹${+(r / 1e3).toFixed(1)}K`
  return `₹${Math.round(r)}`
}

export function niceMax(v: number): number {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}

/** Smooth line through the points that never dips outside its neighbours (no fake negative bumps). */
export function smoothPath(pts: [number, number][]): string {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : ''
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i]
    const [x1, y1] = pts[i + 1]
    const [xp, yp] = pts[i - 1] ?? pts[i]
    const [xn, yn] = pts[i + 2] ?? pts[i + 1]
    const lo = Math.min(y0, y1)
    const hi = Math.max(y0, y1)
    const c1y = Math.min(hi, Math.max(lo, y0 + (y1 - yp) / 6))
    const c2y = Math.min(hi, Math.max(lo, y1 - (yn - y0) / 6))
    d += ` C${x0 + (x1 - xp) / 6},${c1y} ${x1 - (xn - x0) / 6},${c2y} ${x1},${y1}`
  }
  return d
}

