import { QUADRANTS, RINGS, type Blip } from './types'

/** Drawing units: the radar is a circle of radius 500 around 0,0. */
export const RADII = { adopt: 195, trial: 335, assess: 430, caution: 500 }
export const DOT = 16
const GAP = 12 // half the space between quadrants
const inner = { adopt: 0, trial: RADII.adopt, assess: RADII.trial, caution: RADII.assess }

export type Point = { x: number; y: number }

/** Spread each ring's blips over its slice. Same input, same picture. */
export function place(blips: Blip[]): Map<string, Point> {
  const out = new Map<string, Point>()
  for (const q of QUADRANTS) {
    for (const ring of RINGS) {
      const group = blips.filter((b) => b.quadrant === q.id && b.ring === ring.id)
      const r0 = inner[ring.id] + DOT + 6
      const r1 = RADII[ring.id] - DOT - 6
      const edge = GAP + DOT + 6
      // Work in the positive corner, then flip into the right quadrant.
      const keepInside = (p: Point) => {
        p.x = Math.max(p.x, edge)
        p.y = Math.max(p.y, edge)
        const r = Math.hypot(p.x, p.y)
        const to = Math.min(Math.max(r, r0), r1)
        p.x = Math.max((p.x * to) / r, edge)
        p.y = Math.max((p.y * to) / r, edge)
      }
      const points = group.map((_, i) => {
        const angle = ((i + 0.5) / group.length) * (Math.PI / 2)
        const depth = (i * 0.618 + 0.35) % 1
        const r = Math.sqrt(r0 ** 2 + depth * (r1 ** 2 - r0 ** 2))
        return { x: r * Math.cos(angle), y: r * Math.sin(angle) }
      })
      points.forEach(keepInside)
      const area = (Math.PI / 4) * (r1 ** 2 - r0 ** 2)
      const want = Math.min(95, Math.max(DOT * 2 + 8, Math.sqrt(area / Math.max(group.length, 1)) * 1.05))
      for (let step = 0; step < 300; step++) {
        for (let i = 0; i < points.length; i++) {
          for (let j = i + 1; j < points.length; j++) {
            const a = points[i]
            const b = points[j]
            const dx = b.x - a.x || 0.01
            const dy = b.y - a.y || 0.01
            const d = Math.hypot(dx, dy)
            if (d >= want) continue
            const push = ((want - d) / d) * 0.25
            a.x -= dx * push
            a.y -= dy * push
            b.x += dx * push
            b.y += dy * push
          }
        }
        points.forEach(keepInside)
      }
      group.forEach((b, i) => out.set(b.id, { x: points[i].x * q.x, y: points[i].y * q.y }))
    }
  }
  return out
}

export type Label = { id: string; lines: string[]; x: number; y: number; anchor: 'start' | 'end' | 'middle' }

/** Split a long name near its middle. */
function wrap(name: string): string[] | undefined {
  if (name.length < 15) return
  const spaces = [...name].flatMap((c, i) => (c === ' ' ? [i] : []))
  if (!spaces.length) return
  const at = spaces.reduce((a, b) => (Math.abs(b - name.length / 2) < Math.abs(a - name.length / 2) ? b : a))
  return [name.slice(0, at), name.slice(at + 1)]
}

/** Put names beside dots where they fit; skip the ones that would overlap. */
export function placeLabels(
  shown: { id: string; name: string }[],
  all: Map<string, Point>,
  font: number,
  dot: number,
  bounds: { x0: number; x1: number; y0: number; y1: number },
): Label[] {
  type Box = { own?: string; x0: number; x1: number; y0: number; y1: number }
  // The strip along the middle holds the ring names.
  const taken: Box[] = [{ x0: -600, x1: 600, y0: -font * 0.7, y1: font * 0.7 }]
  for (const { id } of shown) {
    const p = all.get(id)
    if (p) taken.push({ own: id, x0: p.x - dot, x1: p.x + dot, y0: p.y - dot, y1: p.y + dot })
  }
  const free = (b: Box, id: string) =>
    b.x0 > bounds.x0 && b.x1 < bounds.x1 && b.y0 > bounds.y0 && b.y1 < bounds.y1 &&
    !taken.some((t) => t.own !== id && b.x0 < t.x1 && b.x1 > t.x0 && b.y0 < t.y1 && b.y1 > t.y0)

  const labels: Label[] = []
  for (const { id, name } of shown) {
    const p = all.get(id)
    if (!p) continue
    const split = wrap(name)
    search: for (const lines of split ? [split, [name]] : [[name]]) {
      const w = Math.max(...lines.map((l) => l.length)) * font * 0.54
      const h = lines.length * font * 1.15
      const off = dot + font * 0.35
      const spots: [number, number, Label['anchor']][] = [
        [off, 0, 'start'],
        [-off, 0, 'end'],
        [0, off + h / 2, 'middle'],
        [0, -off - h / 2, 'middle'],
        [dot * 0.6, dot * 0.75 + h / 2, 'start'],
        [-dot * 0.6, dot * 0.75 + h / 2, 'end'],
        [dot * 0.6, -dot * 0.75 - h / 2, 'start'],
        [-dot * 0.6, -dot * 0.75 - h / 2, 'end'],
      ]
      for (const [dx, dy, anchor] of spots) {
        const x = p.x + dx
        const y = p.y + dy
        const x0 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2
        const box = { x0, x1: x0 + w, y0: y - h / 2, y1: y + h / 2 }
        if (!free(box, id)) continue
        labels.push({ id, lines, x, y, anchor })
        taken.push(box)
        break search
      }
    }
  }
  return labels
}
