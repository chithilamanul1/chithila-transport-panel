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

const _now = new Date()
const _iso = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(d)
export const TODAY = _iso(_now)
export const WEEK_START = _iso(new Date(_now.getTime() - 6 * 86400000))
/** Anything saved before this is old enough for Cleanup to ask about. */
export const OLD_BEFORE = _iso(new Date(_now.getTime() - 14 * 86400000))

export const KINDS: { value: Kind; label: string; name: string; icon: LucideIcon }[] = [
  { value: 'photo', label: 'A photo', name: 'Photo', icon: CameraIcon },
  { value: 'link', label: 'A link', name: 'Link', icon: Link2Icon },
  { value: 'document', label: 'A document', name: 'Document', icon: FileTextIcon },
  { value: 'note', label: 'A note', name: 'Note', icon: StickyNoteIcon },
]

export const TOPICS = ['Home', 'Lorry', 'Health', 'Work', 'Family']

export const SAMPLES: Memory[] = []

export function savedLabel(day: string) {
  const yesterday = _iso(new Date(_now.getTime() - 86400000))
  if (day === TODAY) return 'Today'
  if (day === yesterday) return 'Yesterday'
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
