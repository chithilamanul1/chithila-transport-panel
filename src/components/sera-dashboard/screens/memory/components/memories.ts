import { CameraIcon, FileTextIcon, Link2Icon, StickyNoteIcon, type LucideIcon } from 'lucide-react'

export type Kind = 'photo' | 'link' | 'document' | 'note'

export type Memory = {
  id: string
  kind: Kind
  title: string
  body: string
  topic: string
  /** ISO day. */
  savedOn: string
  favourite: boolean
  url?: string
  file?: { name: string; url: string }
  /** Other words someone might remember it by. */
  keywords?: string
  /** Chosen to stay, in Cleanup. */
  keep?: boolean
}

export const TODAY = '2026-12-31'
export const WEEK_START = '2026-12-28'
/** Anything saved before this is old enough for Cleanup to ask about. */
export const OLD_BEFORE = '2026-12-17'

export const KINDS: { value: Kind; label: string; name: string; icon: LucideIcon }[] = [
  { value: 'photo', label: 'A photo', name: 'Photo', icon: CameraIcon },
  { value: 'link', label: 'A link', name: 'Link', icon: Link2Icon },
  { value: 'document', label: 'A document', name: 'Document', icon: FileTextIcon },
  { value: 'note', label: 'A note', name: 'Note', icon: StickyNoteIcon },
]

export const TOPICS = ['Home', 'Lorry', 'Health', 'Work', 'Family']

export const SAMPLES: Memory[] = [
  {
    id: 'insurance',
    kind: 'document',
    title: 'Lorry WP PP-8993 insurance copy in top dashboard',
    body: 'The paper copy stays in the lorry, so Bandara can reach it.',
    topic: 'Lorry',
    savedOn: '2026-12-30',
    favourite: true,
    keywords: 'truck vehicle papers policy cover certificate driver',
  },
  {
    id: 'wifi',
    kind: 'note',
    title: 'Wi-Fi router password',
    body: 'It’s on the sticker under the router.',
    topic: 'Home',
    savedOn: '2026-12-29',
    favourite: false,
    keywords: 'wifi internet code key network connection',
  },
  {
    id: 'prescription',
    kind: 'photo',
    title: 'Doctor prescription',
    body: 'Show this at the pharmacy.',
    topic: 'Health',
    savedOn: '2026-12-12',
    favourite: false,
    keywords: 'medicine tablets chemist clinic hospital paper',
  },
]

export function savedLabel(day: string) {
  if (day === TODAY) return 'Today'
  if (day === '2026-12-30') return 'Yesterday'
  return new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Loose search: any remembered word counts, and the best matches come first. */
export function searchMemories(items: Memory[], query: string) {
  const all = words(query)
  const asked = all.filter((word) => !FILLER.has(word))
  if (!all.length) return items
  if (!asked.length) return items
  return items
    .map((item) => {
      const known = words(
        [item.title, item.body, item.topic, item.kind, item.url, item.file?.name, item.keywords].join(' ')
      )
      const score = asked.filter((word) =>
        known.some((other) => other.startsWith(word) || (other.length > 3 && word.startsWith(other)))
      ).length
      return { item, score }
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item)
}

// Marks are kept so Sinhala vowel signs do not split a word.
const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/wi-fi/g, 'wifi')
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []

const FILLER = new Set(
  'a an and are at did do does find for from get have i in is it me my of on or our put s show that the thing to was we what where which with you your'.split(
    ' '
  )
)
