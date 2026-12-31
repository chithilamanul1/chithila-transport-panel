export type Block = {
  id: string
  start: string
  end: string
  hours: number
  emoji: string
  text: string
  tone: 'amber' | 'sky' | 'emerald' | 'purple' | 'teal' | 'indigo'
  focus?: boolean
  /** What a re-balance did to it, e.g. "+30 min". */
  change?: string
}

export type PlanName = 'original' | 'balanced'

const ORIGINAL: Block[] = [
  { id: 'wake', start: '04:00 AM', end: '05:30 AM', hours: 1.5, emoji: '🍳', text: 'අවදිවීම සහ පාසල් කෑම', tone: 'amber' },
  { id: 'wash-1', start: '05:30 AM', end: '07:00 AM', hours: 1.5, emoji: '🧺', text: 'රෙදි සේදීම (1 වන වටය) & ගේ අතුගෑම', tone: 'sky' },
  { id: 'wash-2', start: '07:00 AM', end: '08:30 AM', hours: 1.5, emoji: '🧺', text: 'රෙදි සේදීම (2 වන වටය) & වේලීම', tone: 'sky' },
  { id: 'personal', start: '08:30 AM', end: '09:30 AM', hours: 1, emoji: '🚿', text: 'උදෑසන ආහාරය, නෑම සහ පෞද්ගලික වැඩ', tone: 'emerald' },
  { id: 'sewing', start: '09:30 AM', end: '01:00 PM', hours: 3.5, emoji: '🪡', text: 'මහන වැඩ & ව්‍යාපාර කටයුතු', tone: 'purple', focus: true },
  { id: 'lunch', start: '01:00 PM', end: '02:00 PM', hours: 1, emoji: '🍳', text: 'දවල් ආහාරය & කෙටි විවේකය', tone: 'amber' },
  { id: 'folding', start: '02:00 PM', end: '04:00 PM', hours: 2, emoji: '🧹', text: 'රෙදි නැවීම & පසුදිනට සූදානම', tone: 'teal' },
  { id: 'cooking', start: '04:00 PM', end: '07:00 PM', hours: 3, emoji: '🍳', text: 'අමතර වැඩ & රාත්‍රී කෑම පිසීම - 7ට පෙර', tone: 'amber' },
  { id: 'night', start: '07:00 PM', end: '09:00 PM', hours: 2, emoji: '🌙', text: 'රාත්‍රී ආහාරය & නින්දට යාම - 09:00 PM', tone: 'indigo' },
]

export const PLANS: Record<PlanName, Block[]> = {
  original: ORIGINAL,
  balanced: ORIGINAL.map((block) => {
    if (block.id === 'sewing') return { ...block, end: '12:30 PM', hours: 3, change: '30 min less' }
    if (block.id === 'lunch') return { ...block, start: '12:30 PM', hours: 1.5, change: '30 min more' }
    return block
  }),
}

export const DAYS = [
  { id: 'mon', short: 'Mon', name: 'Monday', date: '28', month: 'December' },
  { id: 'tue', short: 'Tue', name: 'Tuesday', date: '29', month: 'December' },
  { id: 'wed', short: 'Wed', name: 'Wednesday', date: '30', month: 'December' },
  { id: 'thu', short: 'Thu', name: 'Thursday', date: '31', month: 'December' },
  { id: 'fri', short: 'Fri', name: 'Friday', date: '1', month: 'January' },
]

export const TODAY = 'thu'

export const TONES: Record<Block['tone'], string> = {
  amber: 'border-amber-200 bg-amber-50 text-amber-950',
  sky: 'border-sky-200 bg-sky-50 text-sky-950',
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  purple: 'border-violet-300 bg-violet-100 text-violet-950',
  teal: 'border-teal-200 bg-teal-50 text-teal-950',
  indigo: 'border-indigo-200 bg-indigo-100/70 text-indigo-950',
}
