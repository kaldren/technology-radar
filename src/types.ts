export type Quadrant = 'techniques' | 'platforms' | 'tools' | 'languages-and-frameworks'
export type Ring = 'adopt' | 'trial' | 'assess' | 'caution'
export type Status = 'new' | 'moved' | 'unchanged'

export type Blip = {
  id: string
  number: number
  name: string
  quadrant: Quadrant
  ring: Ring
  status: Status
  moved?: 'in' | 'out'
  page: number
  mentions: string[]
  providers: string[]
  topics: string[]
  gist: string
  takeaway: string
  azure?: { note: string; url: string; title: string }
}

export type Theme = { id: string; title: string; page: number; text: string; blips: string[] }

export type Edition = {
  edition: {
    id: string
    volume: number
    name: string
    pdf: string
    headline: string
    summary: string
    keyTopics: { title: string; text: string; blips: string[] }[]
    startHere: { blip: string; why: string }[]
  }
  themes: Theme[]
  blips: Blip[]
}

export const RINGS: { id: Ring; name: string; means: string }[] = [
  { id: 'adopt', name: 'Adopt', means: 'Use it where it fits' },
  { id: 'trial', name: 'Trial', means: 'Try it on a project that can take the risk' },
  { id: 'assess', name: 'Assess', means: 'Explore how it could affect you' },
  { id: 'caution', name: 'Caution', means: 'Think carefully before you go on' },
]

export const QUADRANTS: { id: Quadrant; name: string; x: -1 | 1; y: -1 | 1 }[] = [
  { id: 'techniques', name: 'Techniques', x: -1, y: -1 },
  { id: 'tools', name: 'Tools', x: 1, y: -1 },
  { id: 'platforms', name: 'Platforms', x: -1, y: 1 },
  { id: 'languages-and-frameworks', name: 'Languages and frameworks', x: 1, y: 1 },
]

/** The lenses above the radar. Azure leads, because that is the reader's main platform. */
export const LENSES: { id: string; name: string; has: (b: Blip) => boolean }[] = [
  { id: 'azure', name: 'On Azure', has: (b) => !!b.azure },
  ...[
    ['agentic-ai', 'Agentic AI'],
    ['ai-architecture', 'AI architecture'],
    ['ai-models', 'AI models'],
    ['software-architecture', 'Software architecture'],
    ['cloud-platform', 'Cloud architecture'],
    ['security', 'Security'],
    ['data', 'Data'],
    ['engineering-practice', 'Engineering'],
  ].map(([id, name]) => ({ id, name, has: (b: Blip) => b.topics.includes(id) })),
  // These two only mean that Thoughtworks' text names the provider.
  { id: 'aws', name: 'AWS', has: (b) => b.providers.includes('aws') },
  { id: 'gcp', name: 'Google Cloud', has: (b) => b.providers.includes('gcp') },
]
