// Firestore 보안 규칙 테스트 (에뮬레이터). 실행: cd rules-test && npm test
import { readFileSync } from 'node:fs'
import { before, after, beforeEach, describe, it } from 'node:test'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import {
  addDoc, arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, getDoc, getDocs,
  query, serverTimestamp, setDoc, updateDoc, where, setLogLevel,
} from 'firebase/firestore'

setLogLevel('silent')
const G = 'g1'
const DAY = '2026-11-30'
const USERS = {
  alice: { uid: 'alice', email: 'alice@x.com' }, // g1 소유자·멤버
  bob: { uid: 'bob', email: 'bob@x.com' },       // g1 멤버
  carol: { uid: 'carol', email: 'carol@x.com' }, // 외부인
  dave: { uid: 'dave', email: 'dave@x.com' },    // g1에 초대됨 (이메일 인증됨)
  eve: { uid: 'eve', email: 'eve@x.com', verified: false }, // g1에 초대됐지만 이메일 미인증
}

let env
const as = (u) => {
  if (!u) return env.unauthenticatedContext().firestore()
  const { uid, email, verified = true } = USERS[u]
  return env.authenticatedContext(uid, { email, email_verified: verified }).firestore()
}

const entryData = (uid, slot = 0, over = {}) => ({
  authorUid: uid, authorName: uid, dateKey: DAY, slot, text: '감사해요', createdAt: serverTimestamp(), ...over,
})
const entryRef = (db, id) => doc(db, 'groups', G, 'entries', id)
const eid = (uid, slot = 0, day = DAY) => `${uid}_${day}_${slot}`

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-gratitude',
    firestore: { rules: readFileSync('../firestore.rules', 'utf8') },
  })
})
after(() => env.cleanup())

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'groups', G), {
      name: '우리', ownerUid: 'alice', memberUids: ['alice', 'bob'],
      members: { alice: 'alice', bob: 'bob' }, invitedEmails: ['dave@x.com', 'eve@x.com'],
    })
    await setDoc(entryRef(db, eid('alice')), {
      authorUid: 'alice', authorName: 'alice', dateKey: DAY, slot: 0, text: '앨리스의 글', createdAt: new Date(),
    })
    await setDoc(doc(db, 'groups', G, 'entries', eid('alice'), 'comments', 'c1'), {
      authorUid: 'alice', authorName: 'alice', text: '앨리스의 댓글', createdAt: new Date(),
    })
  })
})

describe('그룹 읽기', () => {
  it('멤버는 읽을 수 있다', () => assertSucceeds(getDoc(doc(as('bob'), 'groups', G))))
  it('외부인은 읽을 수 없다', () => assertFails(getDoc(doc(as('carol'), 'groups', G))))
  it('비로그인은 읽을 수 없다', () => assertFails(getDoc(doc(as(null), 'groups', G))))
  it('외부인이 남의 그룹 목록을 쿼리할 수 없다', () =>
    assertFails(getDocs(query(collection(as('carol'), 'groups'), where('memberUids', 'array-contains', 'alice')))))
  it('내 그룹 쿼리는 된다 (앱의 사이드바)', () =>
    assertSucceeds(getDocs(query(collection(as('bob'), 'groups'), where('memberUids', 'array-contains', 'bob')))))
  it('초대받은(인증된) 사람은 읽을 수 있다', () => assertSucceeds(getDoc(doc(as('dave'), 'groups', G))))
  it('초대받았어도 이메일 미인증이면 읽을 수 없다', () => assertFails(getDoc(doc(as('eve'), 'groups', G))))
  it('초대 쿼리는 된다 (앱의 받은 초대)', () =>
    assertSucceeds(getDocs(query(collection(as('dave'), 'groups'), where('invitedEmails', 'array-contains', 'dave@x.com')))))
})

describe('그룹 생성', () => {
  const base = (over = {}) => ({
    name: '새 그룹', ownerUid: 'carol', memberUids: ['carol'], members: { carol: 'carol' },
    invitedEmails: [], createdAt: serverTimestamp(), ...over,
  })
  const create = (u, data) => setDoc(doc(as(u), 'groups', 'new'), data)
  it('정상 생성', () => assertSucceeds(create('carol', base())))
  it('다른 사람을 소유자로 지정 불가', () => assertFails(create('carol', base({ ownerUid: 'alice' }))))
  it('다른 사람을 멤버로 끼워 넣기 불가', () =>
    assertFails(create('carol', base({ memberUids: ['carol', 'alice'], members: { carol: 'c', alice: 'a' } }))))
  it('처음부터 초대 목록 채우기 불가', () => assertFails(create('carol', base({ invitedEmails: ['x@x.com'] }))))
  it('허용되지 않은 필드 불가', () => assertFails(create('carol', base({ isAdmin: true }))))
  it('빈 이름 불가', () => assertFails(create('carol', base({ name: '' }))))
  it('51자 이름 불가', () => assertFails(create('carol', base({ name: 'a'.repeat(51) }))))
  it('비로그인 불가', () => assertFails(create(null, base())))
})

describe('그룹 수정 (초대/수락/탈퇴)', () => {
  const ref = (u) => doc(as(u), 'groups', G)
  it('멤버는 초대할 수 있다', () => assertSucceeds(updateDoc(ref('bob'), { invitedEmails: arrayUnion('new@x.com') })))
  it('외부인은 초대할 수 없다', () => assertFails(updateDoc(ref('carol'), { invitedEmails: arrayUnion('new@x.com') })))
  it('외부인이 스스로 멤버가 될 수 없다', () =>
    assertFails(updateDoc(ref('carol'), { memberUids: arrayUnion('carol'), 'members.carol': 'carol' })))
  it('소유자는 그룹 이름을 바꿀 수 있다 (앱의 rename)', () => assertSucceeds(updateDoc(ref('alice'), { name: '새 이름' })))
  it('소유자도 빈 이름으로는 바꿀 수 없다', () => assertFails(updateDoc(ref('alice'), { name: '' })))
  it('소유자도 51자 이름으로는 바꿀 수 없다', () => assertFails(updateDoc(ref('alice'), { name: 'a'.repeat(51) })))
  it('소유자도 이름과 다른 필드를 함께 바꿀 수 없다', () => assertFails(updateDoc(ref('alice'), { name: '새 이름', ownerUid: 'bob' })))
  it('소유자가 아닌 멤버는 그룹 이름을 바꿀 수 없다', () => assertFails(updateDoc(ref('bob'), { name: '해킹' })))
  it('외부인은 그룹 이름을 바꿀 수 없다', () => assertFails(updateDoc(ref('carol'), { name: '해킹' })))
  it('초대받은 사람은 그룹 이름을 바꿀 수 없다', () => assertFails(updateDoc(ref('dave'), { name: '해킹' })))
  it('멤버는 소유자를 바꿀 수 없다', () => assertFails(updateDoc(ref('bob'), { ownerUid: 'bob' })))
  it('멤버가 다른 멤버를 추방할 수 없다', () =>
    assertFails(updateDoc(ref('bob'), { memberUids: arrayRemove('alice'), 'members.alice': deleteField() })))
  it('초대받은 사람이 수락할 수 있다 (앱의 accept)', () =>
    assertSucceeds(updateDoc(ref('dave'), {
      memberUids: arrayUnion('dave'), invitedEmails: arrayRemove('dave@x.com'), 'members.dave': 'dave',
    })))
  it('이메일 미인증이면 수락할 수 없다', () =>
    assertFails(updateDoc(ref('eve'), {
      memberUids: arrayUnion('eve'), invitedEmails: arrayRemove('eve@x.com'), 'members.eve': 'eve',
    })))
  it('초대받지 않은 사람은 수락할 수 없다', () =>
    assertFails(updateDoc(ref('carol'), {
      memberUids: arrayUnion('carol'), invitedEmails: arrayRemove('carol@x.com'), 'members.carol': 'carol',
    })))
  it('수락하면서 다른 사람을 함께 넣을 수 없다', () =>
    assertFails(updateDoc(ref('dave'), {
      memberUids: arrayUnion('dave', 'carol'), invitedEmails: arrayRemove('dave@x.com'), 'members.dave': 'dave',
    })))
  it('초대받은 사람이 거절할 수 있다', () =>
    assertSucceeds(updateDoc(ref('dave'), { invitedEmails: arrayRemove('dave@x.com') })))
  it('멤버는 탈퇴할 수 있다 (앱의 leave)', () =>
    assertSucceeds(updateDoc(ref('bob'), { memberUids: arrayRemove('bob'), 'members.bob': deleteField() })))
  it('탈퇴한 사람은 더 이상 글을 읽을 수 없다', async () => {
    await assertSucceeds(updateDoc(ref('bob'), { memberUids: arrayRemove('bob'), 'members.bob': deleteField() }))
    await assertFails(getDoc(entryRef(as('bob'), eid('alice'))))
  })
  it('그룹은 삭제할 수 없다', () => assertFails(deleteDoc(ref('alice'))))
})

describe('감사 메시지 읽기', () => {
  it('멤버는 읽을 수 있다', () => assertSucceeds(getDoc(entryRef(as('bob'), eid('alice')))))
  it('멤버는 목록을 읽을 수 있다', () =>
    assertSucceeds(getDocs(collection(as('bob'), 'groups', G, 'entries'))))
  it('외부인은 읽을 수 없다', () => assertFails(getDoc(entryRef(as('carol'), eid('alice')))))
  it('외부인은 목록을 읽을 수 없다', () =>
    assertFails(getDocs(collection(as('carol'), 'groups', G, 'entries'))))
  it('초대만 받은 사람은 읽을 수 없다', () =>
    assertFails(getDocs(collection(as('dave'), 'groups', G, 'entries'))))
  it('비로그인은 읽을 수 없다', () =>
    assertFails(getDocs(collection(as(null), 'groups', G, 'entries'))))
})

describe('감사 메시지 쓰기', () => {
  it('멤버는 슬롯 0,1,2를 쓸 수 있다', async () => {
    for (const s of [0, 1, 2]) await assertSucceeds(setDoc(entryRef(as('bob'), eid('bob', s)), entryData('bob', s)))
  })
  it('4번째(슬롯 3) 글은 쓸 수 없다', () =>
    assertFails(setDoc(entryRef(as('bob'), eid('bob', 3)), entryData('bob', 3))))
  it('임의 ID로 슬롯을 늘릴 수 없다', () =>
    assertFails(setDoc(entryRef(as('bob'), `bob_${DAY}_extra`), entryData('bob', 0))))
  it('같은 슬롯에 덮어쓰기(수정) 불가', async () => {
    await assertSucceeds(setDoc(entryRef(as('bob'), eid('bob')), entryData('bob')))
    await assertFails(setDoc(entryRef(as('bob'), eid('bob')), entryData('bob', 0, { text: '바꿈' })))
  })
  it('남의 이름(authorUid)으로 쓸 수 없다', () =>
    assertFails(setDoc(entryRef(as('bob'), eid('bob')), entryData('alice'))))
  it('남의 ID로 쓸 수 없다', () =>
    assertFails(setDoc(entryRef(as('bob'), eid('alice', 1)), entryData('bob', 1))))
  it('dateKey 와 ID 가 다르면 불가', () =>
    assertFails(setDoc(entryRef(as('bob'), eid('bob')), entryData('bob', 0, { dateKey: '2026-01-01' }))))
  it('외부인은 쓸 수 없다', () =>
    assertFails(setDoc(entryRef(as('carol'), eid('carol')), entryData('carol'))))
  it('초대만 받은 사람은 쓸 수 없다', () =>
    assertFails(setDoc(entryRef(as('dave'), eid('dave')), entryData('dave'))))
  it('비로그인은 쓸 수 없다', () =>
    assertFails(setDoc(entryRef(as(null), eid('bob')), entryData('bob'))))
  it('빈 글 불가', () => assertFails(setDoc(entryRef(as('bob'), eid('bob')), entryData('bob', 0, { text: '' }))))
  it('300자 글은 가능', () =>
    assertSucceeds(setDoc(entryRef(as('bob'), eid('bob')), entryData('bob', 0, { text: 'a'.repeat(300) }))))
  it('301자 글 불가', () =>
    assertFails(setDoc(entryRef(as('bob'), eid('bob')), entryData('bob', 0, { text: 'a'.repeat(301) }))))
  it('createdAt 을 클라이언트가 위조할 수 없다', () =>
    assertFails(setDoc(entryRef(as('bob'), eid('bob')), entryData('bob', 0, { createdAt: new Date('2020-01-01') }))))
  it('허용되지 않은 필드 불가', () =>
    assertFails(setDoc(entryRef(as('bob'), eid('bob')), entryData('bob', 0, { pinned: true }))))
  it('[알려진 한계] 다른 날짜 키로 쓰면 하루 3개 제한을 우회할 수 있다', async () => {
    // README/검토 문서에 적은 남겨 둔 약점. 규칙을 보강하면 이 테스트를 assertFails 로 바꿀 것.
    for (const s of [0, 1, 2]) await assertSucceeds(setDoc(entryRef(as('bob'), eid('bob', s)), entryData('bob', s)))
    await assertSucceeds(setDoc(entryRef(as('bob'), eid('bob', 0, '2099-01-01')), entryData('bob', 0, { dateKey: '2099-01-01' })))
  })
})

describe('감사 메시지 수정/삭제', () => {
  it('작성자는 자기 글을 삭제할 수 있다', () => assertSucceeds(deleteDoc(entryRef(as('alice'), eid('alice')))))
  it('다른 멤버는 남의 글을 삭제할 수 없다', () => assertFails(deleteDoc(entryRef(as('bob'), eid('alice')))))
  it('외부인은 삭제할 수 없다', () => assertFails(deleteDoc(entryRef(as('carol'), eid('alice')))))
  it('작성자도 수정은 할 수 없다', () => assertFails(updateDoc(entryRef(as('alice'), eid('alice')), { text: '수정' })))
  it('다른 멤버는 수정할 수 없다', () => assertFails(updateDoc(entryRef(as('bob'), eid('alice')), { text: '수정' })))
})

describe('댓글', () => {
  const col = (u) => collection(as(u), 'groups', G, 'entries', eid('alice'), 'comments')
  const data = (uid, over = {}) => ({ authorUid: uid, authorName: uid, text: '좋아요', createdAt: serverTimestamp(), ...over })
  it('멤버는 읽을 수 있다', () => assertSucceeds(getDocs(col('bob'))))
  it('외부인은 읽을 수 없다', () => assertFails(getDocs(col('carol'))))
  it('멤버는 쓸 수 있다', () => assertSucceeds(addDoc(col('bob'), data('bob'))))
  it('외부인은 쓸 수 없다', () => assertFails(addDoc(col('carol'), data('carol'))))
  it('비로그인은 쓸 수 없다', () => assertFails(addDoc(col(null), data('bob'))))
  it('남의 이름으로 쓸 수 없다', () => assertFails(addDoc(col('bob'), data('alice'))))
  it('빈 댓글 불가', () => assertFails(addDoc(col('bob'), data('bob', { text: '' }))))
  it('301자 댓글 불가', () => assertFails(addDoc(col('bob'), data('bob', { text: 'a'.repeat(301) }))))
  it('createdAt 위조 불가', () => assertFails(addDoc(col('bob'), data('bob', { createdAt: new Date('2020-01-01') }))))
  it('허용되지 않은 필드 불가', () => assertFails(addDoc(col('bob'), data('bob', { admin: true }))))
  const c1 = (u) => doc(as(u), 'groups', G, 'entries', eid('alice'), 'comments', 'c1')
  it('작성자는 자기 댓글을 삭제할 수 있다', () => assertSucceeds(deleteDoc(c1('alice'))))
  it('다른 멤버는 남의 댓글을 삭제할 수 없다', () => assertFails(deleteDoc(c1('bob'))))
  it('외부인은 삭제할 수 없다', () => assertFails(deleteDoc(c1('carol'))))
  it('작성자도 수정할 수 없다', () => assertFails(updateDoc(c1('alice'), { text: '수정' })))
})

describe('그 외', () => {
  it('정의되지 않은 컬렉션은 모두 막힌다', async () => {
    await assertFails(getDoc(doc(as('alice'), 'users', 'alice')))
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), { admin: true }))
  })
})
