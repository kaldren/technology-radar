import { useEffect, useMemo, useRef, useState } from 'react'
import { DOT, place, placeLabels, RADII } from './layout'
import { QUADRANTS, RINGS, type Blip } from './types'

type Props = {
  blips: Blip[]
  matches: Set<string>
  filtered: boolean
  quadrant: string
  selected?: Blip
  hovered: string
  read: Set<string>
  onHover: (id: string) => void
  onSelect: (id: string) => void
  onQuadrant: (id: string) => void
}

const SIZE = 530 // half of the visible square

export function Radar(p: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(700)
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    watch.observe(frame.current!)
    return () => watch.disconnect()
  }, [])

  const points = useMemo(() => place(p.blips), [p.blips])
  const byId = useMemo(() => new Map(p.blips.map((b) => [b.id, b])), [p.blips])
  const quad = QUADRANTS.find((q) => q.id === p.quadrant)
  const zoom = quad ? 2 : 1
  const move = quad ? { x: -quad.x * 258, y: -quad.y * 258 } : { x: 0, y: 0 }
  const scale = (width / (SIZE * 2)) * zoom // screen pixels per drawing unit
  const dot = quad ? DOT * 0.66 : DOT

  const links = useMemo(() => {
    const s = p.selected
    if (!s) return []
    return p.blips.filter((b) => b.id !== s.id && (s.mentions.includes(b.id) || b.mentions.includes(s.id)))
  }, [p.blips, p.selected])
  const linked = new Set(links.map((b) => b.id))

  const lit = (b: Blip) =>
    p.selected ? b.id === p.selected.id || linked.has(b.id) : p.matches.has(b.id)
  const inView = (b: Blip) => !quad || b.quadrant === quad.id

  const visible = p.blips.filter(inView)
  const named = visible.filter(lit)
  const showNames = p.selected || quad || (p.filtered && named.length <= 24)
  const half = SIZE / zoom
  const labels = showNames
    ? placeLabels(
        p.selected ? [p.selected, ...named.filter((b) => b.id !== p.selected!.id)] : named,
        points,
        12.5 / scale,
        dot + 4,
        { x0: -move.x - half, x1: -move.x + half, y0: -move.y - half, y1: -move.y + half },
      )
    : []

  const hover = byId.get(p.hovered)
  const tip = hover && inView(hover) && !labels.some((l) => l.id === hover.id) ? hover : undefined
  const toScreen = (b: Blip) => {
    const at = points.get(b.id)!
    return { left: (at.x + move.x) * scale + width / 2, top: (at.y + move.y) * scale + width / 2 }
  }

  return (
    <div className="radar" ref={frame}>
      <svg viewBox={`${-SIZE} ${-SIZE} ${SIZE * 2} ${SIZE * 2}`} role="img"
        aria-label="Radar drawing. Every blip is also in the list beside it.">
        <g className="stage" style={{ transform: `scale(${zoom}) translate(${move.x}px, ${move.y}px)` }}>
          {QUADRANTS.map((q) => (
            <g key={q.id} className={`slice ${q.id}`} transform={`scale(${q.x} ${q.y})`}
              onClick={() => !quad && p.onQuadrant(q.id)}>
              {[...RINGS].reverse().map((r) => {
                const R = RADII[r.id]
                return <path key={r.id} className={`band ${r.id}`} d={`M5 5H${R}A${R} ${R} 0 0 1 5 ${R}Z`} />
              })}
            </g>
          ))}
          {p.selected && links.map((b) => {
            const a = points.get(p.selected!.id)!
            const z = points.get(b.id)!
            const bend = 0.12
            const mx = (a.x + z.x) / 2 - (z.y - a.y) * bend
            const my = (a.y + z.y) / 2 + (z.x - a.x) * bend
            return <path key={b.id} className="tie" d={`M${a.x} ${a.y}Q${mx} ${my} ${z.x} ${z.y}`} />
          })}
          {p.blips.map((b) => {
            const at = points.get(b.id)!
            const on = lit(b)
            const angle = (Math.atan2(-at.y, -at.x) * 180) / Math.PI + (b.moved === 'out' ? 180 : 0)
            const cls = ['blip', b.quadrant, on ? '' : 'dim', b.id === p.selected?.id ? 'selected' : '',
              b.id === p.hovered ? 'hot' : '', p.read.has(b.id) ? 'read' : ''].join(' ')
            return (
              <g key={b.id} className={cls} style={{ transform: `translate(${at.x}px, ${at.y}px) scale(${dot / DOT})` }}
                onClick={(e) => { e.stopPropagation(); p.onSelect(b.id) }}
                onMouseEnter={() => p.onHover(b.id)} onMouseLeave={() => p.onHover('')}>
                <circle className="hit" r={DOT + 6} />
                {b.status === 'new' && <circle className="halo" r={DOT + 1} />}
                {b.status === 'moved' && <path className="arc" transform={`rotate(${angle})`} d="M9.5 -14.5A17.3 17.3 0 0 1 9.5 14.5" />}
                <circle className="dot" r={DOT - 3} />
                <text className="num" dy="0.35em">{b.number}</text>
              </g>
            )
          })}
          {RINGS.map((r, i) => {
            const from = i ? RADII[RINGS[i - 1].id] : 0
            const mid = (from + RADII[r.id]) / 2
            return [-1, 1].map((side) => (
              <text key={r.id + side} className="ring-name" x={mid * side} y={0} dy="0.35em"
                style={{ fontSize: Math.min(15, 12 / scale) }}>{r.name}</text>
            ))
          })}
          {labels.map((l) => {
            const b = byId.get(l.id)!
            return (
              <text key={l.id} className={`name ${b.id === p.selected?.id ? 'selected' : ''}`} x={l.x} y={l.y} 
                textAnchor={l.anchor} style={{ fontSize: 12.5 / scale, strokeWidth: 4 / scale }}>
                {l.lines.map((line, i) => (
                  <tspan key={i} x={l.x} dy={`${i ? 1.15 : 0.33 - (l.lines.length - 1) * 0.575}em`}>{line}</tspan>
                ))}
              </text>
            )
          })}
        </g>
      </svg>
      {quad ? (
        <button className={`corner whole ${quad.x < 0 ? 'left' : 'right'} ${quad.y < 0 ? 'top' : 'bottom'}`} onClick={() => p.onQuadrant('')}>Show whole radar</button>
      ) : (
        QUADRANTS.map((q) => (
          <button key={q.id} className={`corner ${q.id} ${q.x < 0 ? 'left' : 'right'} ${q.y < 0 ? 'top' : 'bottom'}`}
            onClick={() => p.onQuadrant(q.id)}>{q.name}</button>
        ))
      )}
      {tip && (
        <div className={`tip ${toScreen(tip).left > width / 2 ? 'to-left' : ''}`} style={toScreen(tip)}>
          <strong>{tip.name}</strong>
          <span>{tip.gist}</span>
        </div>
      )}
    </div>
  )
}
