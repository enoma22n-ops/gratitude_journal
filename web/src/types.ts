export interface AppUser { uid: string; name: string; email: string }

export interface Group {
  id: string
  name: string
  ownerUid: string
  memberUids: string[]
  members: Record<string, string> // uid -> 표시 이름
  invitedEmails: string[]
}

export interface Entry {
  id: string
  authorUid: string
  authorName: string
  dateKey: string // yyyy-MM-dd
  slot: number // 0..2
  text: string
  createdAt: Date
}

export interface Comment {
  id: string
  authorUid: string
  authorName: string
  text: string
  createdAt: Date
}

export const DAILY_LIMIT = 3
export const MAX_LENGTH = 300

export function dateKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function displayDate(key: string): string {
  if (key === dateKey()) return '오늘'
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })
}

export function displayTime(d: Date): string {
  return d.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })
}
