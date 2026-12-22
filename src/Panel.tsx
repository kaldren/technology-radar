import { CLOUDS, QUADRANTS, RINGS, type Blip, type Edition, type Theme } from './types'

export const ringName = (id: string) => RINGS.find((r) => r.id === id)?.name ?? id
export const quadrantName = (id: string) => QUADRANTS.find((q) => q.id === id)?.name ?? id
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function statusText(b: Blip) {
  if (b.status === 'new') return 'New'
  if (b.status === 'moved') return b.moved === 'out' ? 'Moved out' : 'Moved in'
  return 'No change'
}

export function Dot({ blip, read }: { blip: Blip; read?: boolean }) {
  return <span className={`chip-dot ${blip.quadrant} ${blip.status} ${read ? 'read' : ''}`}>{blip.number}</span>
}

type RowProps = { blip: Blip; note?: string; read: Set<string>; open: (id: string) => void; hover: (id: string) => void }

export function Row({ blip, note, read, open, hover }: RowProps) {
  return (
    <li>
      <button className="row" onClick={() => open(blip.id)} onMouseEnter={() => hover(blip.id)} onMouseLeave={() => hover('')}
        onFocus={() => hover(blip.id)} onBlur={() => hover('')}>
        <Dot blip={blip} read={read.has(blip.id)} />
        <span className="row-text">
          <span className="row-name">
            {blip.name}
            {blip.status !== 'unchanged' && <em>{statusText(blip)}</em>}
            {read.has(blip.id) && <em>Read</em>}
          </span>
          <span className="row-gist">{note ?? blip.gist}</span>
        </span>
      </button>
    </li>
  )
}

type Shared = {
  data: Edition
  read: Set<string>
  open: (id: string) => void
  hover: (id: string) => void
}

export function Overview({ data, read, open, hover, focus, browse }: Shared & {
  focus: (id: string) => void
  browse: () => void
}) {
  const e = data.edition
  const byId = new Map(data.blips.map((b) => [b.id, b]))
  const count = (s: string) => data.blips.filter((b) => b.status === s).length
  const done = data.blips.filter((b) => read.has(b.id)).length
  return (
    <article>
      <h1>{e.name}</h1>
      <p className="facts">
        Volume {e.volume}. {data.blips.length} blips: {count('new')} new, {count('moved')} moved, {count('unchanged')} unchanged.
      </p>
      <p className="headline">{e.headline}</p>
      <p className="summary">{e.summary}</p>
      <div className="actions">
        <button className="primary" onClick={browse}>Browse all {data.blips.length} blips</button>
        <a className="button" href={e.pdf} target="_blank" rel="noreferrer">Original PDF</a>
        <a className="button" href="https://www.thoughtworks.com/radar" target="_blank" rel="noreferrer">Thoughtworks website</a>
      </div>
      {done > 0 && (
        <p className="progress">
          <progress max={data.blips.length} value={done} aria-label="Blips read" />
          {done} of {data.blips.length} read
        </p>
      )}

      <h2>Important topics</h2>
      <ul className="topics">
        {e.keyTopics.map((k, i) => (
          <li key={k.title}>
            <button onClick={() => focus(`topic:${i}`)}>
              <strong>{k.title}</strong>
              <span>{k.text}</span>
              <span className="dots">{k.blips.map((id) => byId.get(id)).map((b) => b && <Dot key={b.id} blip={b} />)}</span>
            </button>
          </li>
        ))}
      </ul>

      <h2>Themes from Thoughtworks</h2>
      <ul className="themes">
        {data.themes.map((t) => (
          <li key={t.id}>
            <button onClick={() => focus(`theme:${t.id}`)}>
              <strong>{t.title}</strong>
              <span>{plural(t.blips.length, 'blip')}</span>
            </button>
          </li>
        ))}
      </ul>

      <h2>Start here</h2>
      <ul className="rows">
        {e.startHere.map((s) => {
          const b = byId.get(s.blip)
          return b && <Row key={b.id} blip={b} note={s.why} {...{ read, open, hover }} />
        })}
      </ul>
    </article>
  )
}

export function Results({ data, title, intro, theme, matches, ranked, read, open, hover, clear }: Shared & {
  title: string
  intro?: string
  theme?: Theme
  matches: Blip[]
  ranked: boolean
  clear: () => void
}) {
  const row = (b: Blip) => <Row key={b.id} blip={b} {...{ read, open, hover }} />
  return (
    <article>
      <div className="panel-top">
        <button className="back" onClick={clear}>Back to overview</button>
      </div>
      <h1 className="smaller">{title}</h1>
      {intro && <p className="summary">{intro}</p>}
      {theme && (
        <>
          <p className="summary">{theme.text}</p>
          <p className="sources">
            <a href={`${data.edition.pdf}#page=${theme.page}`} target="_blank" rel="noreferrer">Read it in the PDF, page {theme.page}</a>
          </p>
        </>
      )}
      {!theme && <p className="facts" role="status">{plural(matches.length, 'blip')}</p>}
      {matches.length === 0 && <p className="empty">Nothing matches. Try a shorter search or remove a filter.</p>}
      {ranked ? (
        <ul className="rows">{matches.map(row)}</ul>
      ) : (
        RINGS.map((r) => {
          const group = matches.filter((b) => b.ring === r.id)
          return group.length > 0 && (
            <section key={r.id}>
              <h3>{r.name} <span>{r.means}</span></h3>
              <ul className="rows">{group.map(row)}</ul>
            </section>
          )
        })
      )}
    </article>
  )
}

export function Detail({ data, blip, read, saved, open, hover, close, backLabel, step, position, toggleRead, toggleSaved }: Shared & {
  blip: Blip
  saved: Set<string>
  close: () => void
  backLabel: string
  step: (by: number) => void
  position: string
  toggleRead: (id: string) => void
  toggleSaved: (id: string) => void
}) {
  const near = data.blips.filter((b) => b.id !== blip.id && (blip.mentions.includes(b.id) || b.mentions.includes(blip.id)))
  const isRead = read.has(blip.id)
  const isSaved = saved.has(blip.id)
  return (
    <article className="detail">
      <div className="panel-top">
        <button className="back" onClick={close}>{backLabel}</button>
        <span className="stepper">
          <button onClick={() => step(-1)} aria-label="Previous blip" title="Previous (left arrow)">←</button>
          {position}
          <button onClick={() => step(1)} aria-label="Next blip" title="Next (right arrow)">→</button>
        </span>
      </div>
      <h1><Dot blip={blip} /> {blip.name}</h1>
      <p className="facts">
        <b className={`ring-tag ${blip.ring}`}>{ringName(blip.ring)}</b> {quadrantName(blip.quadrant)}. {statusText(blip)}{blip.status === 'new' ? ' in this edition' : ''}.
      </p>
      <p className="headline">{blip.gist}</p>
      <dl className="notes">
        <div>
          <dt>For an architect</dt>
          <dd>{blip.takeaway}</dd>
        </div>
        {CLOUDS.map(({ id, name }) => {
          const cloud = blip[id]
          return cloud && (
            <div key={id} className={`cloud ${id}`}>
              <dt>{name}</dt>
              <dd>
                {cloud.note}{' '}
                <a href={cloud.url} target="_blank" rel="noreferrer">{cloud.title}</a>
              </dd>
            </div>
          )
        })}
      </dl>
      <div className="actions">
        <a className="button primary" href={`https://www.thoughtworks.com/radar/${blip.quadrant}/${blip.id}`} target="_blank" rel="noreferrer">Read on thoughtworks.com</a>
        <a className="button" href={`${data.edition.pdf}#page=${blip.page}`} target="_blank" rel="noreferrer">PDF page {blip.page}</a>
      </div>
      <div className="actions">
        <button aria-pressed={isRead} onClick={() => toggleRead(blip.id)}>{isRead ? 'Read' : 'Mark as read'}</button>
        <button aria-pressed={isSaved} onClick={() => toggleSaved(blip.id)}>{isSaved ? 'Saved' : 'Save for later'}</button>
      </div>
      {near.length > 0 && (
        <>
          <h2>Connected blips</h2>
          <ul className="rows">{near.map((b) => <Row key={b.id} blip={b} {...{ read, open, hover }} />)}</ul>
        </>
      )}
    </article>
  )
}
