import { useEffect, useMemo, useState, useCallback } from 'react'
import {
  addDoc, arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, limit, onSnapshot,
  orderBy, query, serverTimestamp, setDoc, updateDoc, where,
  type DocumentData, type QueryDocumentSnapshot,
} from 'firebase/firestore'
import {
  onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut as fbSignOut,
} from 'firebase/auth'
import { auth, db, googleProvider } from './firebase'
import {
  DAILY_LIMIT, MAX_LENGTH, dateKey,
  type AppUser, type Comment, type Entry, type Group,
} from './types'

type Snap = QueryDocumentSnapshot<DocumentData>
const ts = (d: Snap) => (d.data({ serverTimestamps: 'estimate' }).createdAt?.toDate?.() as Date | undefined) ?? new Date()
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

// ───────── 인증 ─────────
export function useAuth() {
  const [user, setUser] = useState<AppUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => onAuthStateChanged(auth, (u) => {
    if (u) {
      const email = (u.email ?? '').toLowerCase()
      setUser({ uid: u.uid, email, name: u.displayName ?? email.split('@')[0] ?? '친구' })
    } else setUser(null)
    setLoading(false)
  }), [])

  const signIn = useCallback(async () => {
    setError(null)
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (e: any) {
      if (e?.code === 'auth/popup-blocked') return signInWithRedirect(auth, googleProvider)
      if (e?.code === 'auth/popup-closed-by-user' || e?.code === 'auth/cancelled-popup-request') return
      setError(msg(e))
    }
  }, [])

  return { user, loading, error, signIn, signOut: () => fbSignOut(auth) }
}

// ───────── 그룹 ─────────
const toGroup = (d: Snap): Group | null => {
  const x = d.data()
  if (typeof x.name !== 'string' || typeof x.ownerUid !== 'string' || !Array.isArray(x.memberUids)) return null
  return { id: d.id, name: x.name, ownerUid: x.ownerUid, memberUids: x.memberUids, members: x.members ?? {}, invitedEmails: x.invitedEmails ?? [] }
}

export function useGroups(me: AppUser, onError: (m: string) => void) {
  const [groups, setGroups] = useState<Group[]>([])
  const [invitations, setInvitations] = useState<Group[]>([])
  const col = collection(db, 'groups')

  useEffect(() => {
    const parse = (s: { docs: Snap[] }) => s.docs.map(toGroup).filter((g): g is Group => !!g)
    const u1 = onSnapshot(query(col, where('memberUids', 'array-contains', me.uid)),
      (s) => setGroups(parse(s).sort((a, b) => a.name.localeCompare(b.name, 'ko'))), (e) => onError(msg(e)))
    const u2 = onSnapshot(query(col, where('invitedEmails', 'array-contains', me.email)),
      (s) => setInvitations(parse(s)), (e) => onError(msg(e)))
    return () => { u1(); u2() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.uid, me.email])

  const run = async (fn: () => Promise<unknown>) => { try { await fn(); return true } catch (e) { onError(msg(e)); return false } }
  const ref = (g: Group) => doc(db, 'groups', g.id)

  return {
    groups, invitations,
    createGroup: (name: string) => {
      const n = name.trim()
      if (!n) return Promise.resolve(false)
      return run(() => addDoc(col, {
        name: n, ownerUid: me.uid, memberUids: [me.uid], members: { [me.uid]: me.name },
        invitedEmails: [], createdAt: serverTimestamp(),
      }))
    },
    invite: (email: string, g: Group) => {
      const e = email.trim().toLowerCase()
      if (!e.includes('@') || !e.includes('.')) { onError('올바른 이메일을 입력해 주세요.'); return Promise.resolve(false) }
      return run(() => updateDoc(ref(g), { invitedEmails: arrayUnion(e) }))
    },
    rename: (g: Group, name: string) => {
      const n = name.trim()
      if (!n) return Promise.resolve(false)
      return run(() => updateDoc(ref(g), { name: n.slice(0, 50) }))
    },
    cancelInvite: (email: string, g: Group) => run(() => updateDoc(ref(g), { invitedEmails: arrayRemove(email) })),
    accept: (g: Group) => run(() => updateDoc(ref(g), {
      memberUids: arrayUnion(me.uid), invitedEmails: arrayRemove(me.email), [`members.${me.uid}`]: me.name,
    })),
    decline: (g: Group) => run(() => updateDoc(ref(g), { invitedEmails: arrayRemove(me.email) })),
    leave: (g: Group) => run(() => updateDoc(ref(g), { memberUids: arrayRemove(me.uid), [`members.${me.uid}`]: deleteField() })),
  }
}

// ───────── 감사 메시지 ─────────
export function useEntries(groupId: string, me: AppUser, onError: (m: string) => void) {
  const [entries, setEntries] = useState<Entry[]>([])
  const col = useMemo(() => collection(db, 'groups', groupId, 'entries'), [groupId])

  useEffect(() => onSnapshot(query(col, orderBy('createdAt', 'desc'), limit(300)),
    (s) => setEntries(s.docs.flatMap((d) => {
      const x = d.data()
      if (!x.authorUid || !x.authorName || !x.dateKey || typeof x.text !== 'string') return []
      return [{ id: d.id, authorUid: x.authorUid, authorName: x.authorName, dateKey: x.dateKey, slot: x.slot ?? 0, text: x.text, createdAt: ts(d) }]
    })),
    (e) => onError(msg(e))), [col])

  const key = dateKey()
  const mine = entries.filter((e) => e.authorUid === me.uid && e.dateKey === key)

  return {
    entries, myToday: mine, remaining: Math.max(0, DAILY_LIMIT - mine.length),
    // 문서 ID = {uid}_{날짜}_{슬롯} → 보안 규칙이 하루 3개를 강제
    async add(text: string) {
      const t = text.trim()
      if (!t) return false
      const used = new Set(mine.map((e) => e.slot))
      const slot = [0, 1, 2].find((i) => !used.has(i))
      if (slot === undefined) { onError('오늘의 감사는 3개까지 남길 수 있어요.'); return false }
      try {
        await setDoc(doc(col, `${me.uid}_${key}_${slot}`), {
          authorUid: me.uid, authorName: me.name, dateKey: key, slot,
          text: t.slice(0, MAX_LENGTH), createdAt: serverTimestamp(),
        })
        return true
      } catch (e) { onError(msg(e)); return false }
    },
    async remove(e: Entry) { try { await deleteDoc(doc(col, e.id)) } catch (err) { onError(msg(err)) } },
  }
}

// ───────── 댓글 ─────────
export function useComments(groupId: string, entryId: string, me: AppUser, onError: (m: string) => void) {
  const [comments, setComments] = useState<Comment[]>([])
  const col = useMemo(() => collection(db, 'groups', groupId, 'entries', entryId, 'comments'), [groupId, entryId])

  useEffect(() => onSnapshot(query(col, orderBy('createdAt')),
    (s) => setComments(s.docs.flatMap((d) => {
      const x = d.data()
      if (!x.authorUid || !x.authorName || typeof x.text !== 'string') return []
      return [{ id: d.id, authorUid: x.authorUid, authorName: x.authorName, text: x.text, createdAt: ts(d) }]
    })),
    (e) => onError(msg(e))), [col])

  return {
    comments,
    async add(text: string) {
      const t = text.trim()
      if (!t) return false
      try {
        await addDoc(col, { authorUid: me.uid, authorName: me.name, text: t.slice(0, MAX_LENGTH), createdAt: serverTimestamp() })
        return true
      } catch (e) { onError(msg(e)); return false }
    },
    remove: (c: Comment) => deleteDoc(doc(col, c.id)).catch((e) => onError(msg(e))),
  }
}
