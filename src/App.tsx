import MiniSearch from 'minisearch'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Detail, Overview, quadrantName, Results, ringName } from './Panel'
import { Radar } from './Radar'
import { NO_FILTERS, useStoredSet, useView } from './state'
import radar from './radar.json'
import { LENSES, RINGS, type Blip, type Edition } from './types'

const data = radar as Edition
const { blips, edition } = data

const STATUSES = [
  ['new', 'New'],
  ['moved', 'Moved'],
  ['unchanged', 'No change'],
]

export function App() {
  const [view, go] = useView()
  const [hovered, setHovered] = useState('')
  const [read, toggleRead] = useStoredSet('radar-read')
  const [saved, toggleSaved] = useStoredSet('radar-saved')
  const search = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  const index = useMemo(() => {
    const mini = new MiniSearch<Blip>({
      fields: ['name', 'gist', 'takeaway', 'azure', 'aws', 'gcp'],
      extractField: (b, field) =>
        field === 'azure' || field === 'aws' || field === 'gcp' ? (b[field]?.note ?? '') : String(b[field as keyof Blip]),
      searchOptions: { boost: { name: 6, gist: 2, azure: 1.5 }, prefix: true, fuzzy: (t) => (t.length > 4 ? 0.2 : false), combineWith: 'AND' },
    })
    mini.addAll(blips)
    return mini
  }, [])

  const [focusKind, focusId] = view.focus.split(':')
  const theme = focusKind === 'theme' ? data.themes.find((t) => t.id === focusId) : undefined
  const topic = focusKind === 'topic' ? data.edition.keyTopics[Number(focusId)] : undefined
  const lens = LENSES.find((l) => l.id === view.lens)
  const q = view.q.trim()

  // Everything except the lens, so each lens can show how many blips it would leave.
  const base = useMemo(() => {
    let list = blips
    if (q) {
      const byId = new Map(blips.map((b) => [b.id, b]))
      list = index.search(q).map((r) => byId.get(r.id)!)
    }
    const inFocus = theme?.blips ?? topic?.blips
    return list.filter(
      (b) =>
        (!inFocus || inFocus.includes(b.id)) &&
        (!view.quadrant || b.quadrant === view.quadrant) &&
        (!view.ring || b.ring === view.ring) &&
        (!view.status || b.status === view.status) &&
        (view.mine !== 'saved' || saved.has(b.id)) &&
        (view.mine !== 'unread' || !read.has(b.id)),
    )
  }, [index, q, theme, topic, view.quadrant, view.ring, view.status, view.mine, saved, read])
  const matches = useMemo(() => (lens ? base.filter(lens.has) : base), [base, lens])
  const matchIds = useMemo(() => new Set(matches.map((b) => b.id)), [matches])

  const filtered = !!(q || lens || view.quadrant || view.ring || view.status || view.mine || theme || topic)
  const listing = filtered || !!view.list
  const selected = blips.find((b) => b.id === view.blip)
  const walk = selected && matchIds.has(selected.id) && matches.length > 1 ? matches : blips
  const at = selected ? walk.findIndex((b) => b.id === selected.id) : -1

  const open = (id: string) => { setHovered(''); go({ blip: id }) }
  const step = (by: number) => open(walk[(at + by + walk.length) % walk.length].id)
  // Choosing a filter means "show me the set", so it also closes an open blip.
  const filter = (change: object, replace = false) => go({ blip: '', ...change }, replace)
  const toggle = (key: 'lens' | 'ring' | 'status' | 'mine', value: string) =>
    filter({ [key]: view[key] === value ? '' : value })

  useEffect(() => {
    panel.current?.scrollTo(0, 0)
    // On narrow screens the panel sits below the radar, so bring it into view.
    if ((view.blip || view.focus) && matchMedia('(max-width: 1100px)').matches) panel.current?.scrollIntoView()
  }, [view.blip, view.focus, view.lens, view.quadrant])

  useEffect(() => {
    document.title = [selected?.name, `${edition.name} radar`].filter(Boolean).join(' | ')
  }, [selected])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement
      if (e.key === '/' && !typing) {
        e.preventDefault()
        search.current?.focus()
      } else if (e.key === 'Escape') {
        if (selected) go({ blip: '' })
        else if (listing) go(NO_FILTERS)
        if (typing) (e.target as HTMLElement).blur()
      } else if (selected && !typing && e.key === 'ArrowRight') step(1)
      else if (selected && !typing && e.key === 'ArrowLeft') step(-1)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  const title = theme?.title ?? topic?.title ?? (q ? `Results for "${q}"` : [
    lens?.name,
    view.quadrant && quadrantName(view.quadrant),
    view.ring && ringName(view.ring),
    view.status && STATUSES.find(([id]) => id === view.status)?.[1],
    view.mine === 'saved' ? 'Saved' : view.mine === 'unread' ? 'Not read yet' : '',
  ].filter(Boolean).join(', ') || 'All blips')
  const shared = { data, read, open, hover: setHovered }

  return (
    <div className="app">
      <header>
        <button className="brand" onClick={() => go({ ...NO_FILTERS, blip: '' })}>Technology Radar</button>
        <span className="edition">{edition.name}</span>
        <label className="search">
          <span className="sr">Search the radar</span>
          <input ref={search} type="search" placeholder="Search names and notes" value={view.q}
            onChange={(e) => filter({ q: e.target.value }, !!view.q)} />
          <kbd>/</kbd>
        </label>
      </header>

      <nav className="lenses" aria-label="Show blips about">
        {LENSES.map((l) => {
          const n = base.filter(l.has).length
          return (
            <button key={l.id} className={l.id} aria-pressed={view.lens === l.id} disabled={!n && view.lens !== l.id}
              onClick={() => toggle('lens', l.id)}>{l.name} <span>{n}</span></button>
          )
        })}
      </nav>

      <main>
        <section className="stage-side" aria-label="Radar">
          <Radar blips={blips} matches={matchIds} filtered={filtered} quadrant={view.quadrant} selected={selected}
            hovered={hovered} read={read} onHover={setHovered} onSelect={open}
            onQuadrant={(id) => filter({ quadrant: id })} />
          <div className="legend">
            <div role="group" aria-label="Ring">
              {RINGS.map((r) => (
                <button key={r.id} title={r.means} aria-pressed={view.ring === r.id} onClick={() => toggle('ring', r.id)}>{r.name}</button>
              ))}
            </div>
            <div role="group" aria-label="Status">
              {STATUSES.map(([id, name]) => (
                <button key={id} aria-pressed={view.status === id} onClick={() => toggle('status', id)}>
                  <i className={`key ${id}`} />{name}
                </button>
              ))}
            </div>
            <div role="group" aria-label="My marks">
              <button aria-pressed={view.mine === 'unread'} onClick={() => toggle('mine', 'unread')}>Not read</button>
              <button aria-pressed={view.mine === 'saved'} onClick={() => toggle('mine', 'saved')}>Saved</button>
            </div>
          </div>
        </section>

        <section className={`panel ${selected || listing ? 'active' : ''}`} ref={panel} aria-label="Details">
          {selected ? (
            <Detail key={selected.id} {...shared} blip={selected} saved={saved}
              close={() => go({ blip: '' })} backLabel={listing ? 'Back to list' : 'Back to overview'}
              step={step} position={`${at + 1} of ${walk.length}`} toggleRead={toggleRead} toggleSaved={toggleSaved} />
          ) : listing ? (
            <Results {...shared} title={title} intro={topic?.text} theme={theme} matches={matches} ranked={!!q}
              clear={() => go(NO_FILTERS)} />
          ) : (
            <Overview {...shared} focus={(id) => go({ focus: id })} browse={() => go({ list: 'all' })} />
          )}
          <footer>
            An unofficial companion to the{' '}
            <a href="https://www.thoughtworks.com/radar" target="_blank" rel="noreferrer">Thoughtworks Technology Radar</a>{' '}
            (<a href={edition.pdf} target="_blank" rel="noreferrer">{edition.name} PDF</a>), not affiliated with Thoughtworks. The radar is
            © Thoughtworks, Inc. The summaries and notes here were written by Claude, so check them before you rely on them.
          </footer>
        </section>
      </main>
    </div>
  )
}
