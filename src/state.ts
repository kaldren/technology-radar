import { useCallback, useEffect, useState } from 'react'

/** Everything the reader can choose lives in the URL, so any view can be bookmarked. */
export type View = {
  q: string
  lens: string
  quadrant: string
  ring: string
  status: string
  mine: string // 'saved' or 'unread'
  focus: string // 'theme:<id>' or 'topic:<number>'
  blip: string
  list: string
}

const KEYS = ['q', 'lens', 'quadrant', 'ring', 'status', 'mine', 'focus', 'blip', 'list'] as const
export const NO_FILTERS = { q: '', lens: '', quadrant: '', ring: '', status: '', mine: '', focus: '', list: '' }

function read(): View {
  const params = new URLSearchParams(location.search)
  const view = {} as View
  for (const k of KEYS) view[k] = params.get(k) ?? ''
  return view
}

function hrefFor(view: View) {
  const params = new URLSearchParams()
  for (const k of KEYS) if (view[k]) params.set(k, view[k])
  const query = params.toString()
  return location.pathname + (query ? `?${query}` : '')
}

export function useView() {
  const [view, setView] = useState(read)
  useEffect(() => {
    const onPop = () => setView(read())
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])
  const go = useCallback((change: Partial<View>, replace = false) => {
    const next = { ...read(), ...change }
    const href = hrefFor(next)
    if (href !== location.pathname + location.search) history[replace ? 'replaceState' : 'pushState'](null, '', href)
    setView(next)
  }, [])
  return [view, go] as const
}

/** A set of blip ids kept in this browser. */
export function useStoredSet(key: string) {
  const [ids, setIds] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) ?? '[]'))
    } catch {
      return new Set()
    }
  })
  const toggle = useCallback(
    (id: string) =>
      setIds((old) => {
        const next = new Set(old)
        if (!next.delete(id)) next.add(id)
        try {
          localStorage.setItem(key, JSON.stringify([...next]))
        } catch {
          // Storage can be blocked; the marks then last until the page closes.
        }
        return next
      }),
    [key],
  )
  return [ids, toggle] as const
}
