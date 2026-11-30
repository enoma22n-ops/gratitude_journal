import { useMemo, useState } from 'react'
import { useComments, useEntries, type useGroups } from '../data'
import { DAILY_LIMIT, MAX_LENGTH, displayDate, displayTime, type AppUser, type Entry, type Group } from '../types'
import Modal from './Modal'

type Groups = ReturnType<typeof useGroups>
interface Props { group: Group; me: AppUser; groups: Groups; onError: (m: string) => void }

export default function GroupView({ group, me, groups, onError }: Props) {
  const store = useEntries(group.id, me, onError)
  const [draft, setDraft] = useState('')
  const [showInvite, setShowInvite] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [renaming, setRenaming] = useState<string | null>(null)

  const days = useMemo(() => {
    const m = new Map<string, Entry[]>()
    store.entries.forEach((e) => m.set(e.dateKey, [...(m.get(e.dateKey) ?? []), e]))
    return [...m.entries()]
      .map(([key, items]) => ({ key, items: items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()) }))
      .sort((a, b) => b.key.localeCompare(a.key))
  }, [store.entries])

  const send = async () => { if (await store.add(draft)) setDraft('') }

  return (
    <div className="group-view">
      <div className="group-head">
        <div>
          <h1 className="title big">
            {group.name}
            {group.ownerUid === me.uid && (
              <button className="btn soft xs rename" onClick={() => setRenaming(group.name)} title="그룹 이름 변경">✏️ 이름 변경</button>
            )}
          </h1>
          <div className="soft">{group.memberUids.map((u) => group.members[u] ?? '친구').join(' · ')}</div>
        </div>
        <div className="row">
          <button className="btn accent" onClick={() => setShowInvite(true)}>친구 초대</button>
          <button className="btn soft" onClick={() => setConfirmLeave(true)} title="그룹 나가기">나가기</button>
        </div>
      </div>

      <section className="card composer">
        <div className="row between">
          <h2 className="title">오늘의 감사</h2>
          <div className="dots">
            {Array.from({ length: DAILY_LIMIT }, (_, i) => <i key={i} className={i < store.myToday.length ? 'on' : ''} />)}
            <span className="soft small">{store.myToday.length}/{DAILY_LIMIT}</span>
          </div>
        </div>
        {store.remaining > 0 ? (
          <form className="row" onSubmit={(e) => { e.preventDefault(); send() }}>
            <textarea className="input grow" rows={2} maxLength={MAX_LENGTH} value={draft}
              placeholder="오늘 고마웠던 일을 적어보세요" onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
            <button className="btn accent" disabled={!draft.trim()}>남기기</button>
          </form>
        ) : <p className="soft">오늘의 감사 3개를 모두 남겼어요 🌙 내일 또 만나요.</p>}
      </section>

      {store.entries.length === 0 && <p className="soft">아직 남겨진 감사가 없어요. 첫 마음을 적어볼까요?</p>}
      {days.map((day) => (
        <section key={day.key} className="day">
          <h3 className="title accent-text">{displayDate(day.key)}</h3>
          {day.items.map((e) => <EntryCard key={e.id} entry={e} me={me} groupId={group.id} onRemove={() => store.remove(e)} onError={onError} />)}
        </section>
      ))}

      {renaming !== null && (
        <Modal onClose={() => setRenaming(null)}>
          <h2 className="title">그룹 이름 변경</h2>
          <form className="row" onSubmit={(e) => { e.preventDefault(); groups.rename(group, renaming); setRenaming(null) }}>
            <input autoFocus className="input grow" maxLength={50} value={renaming} onChange={(e) => setRenaming(e.target.value)} />
            <button className="btn accent" disabled={!renaming.trim() || renaming.trim() === group.name}>저장</button>
          </form>
        </Modal>
      )}
      {showInvite && <InviteModal group={group} groups={groups} onClose={() => setShowInvite(false)} />}
      {confirmLeave && (
        <Modal onClose={() => setConfirmLeave(false)}>
          <h2 className="title">이 그룹에서 나갈까요?</h2>
          <div className="row end">
            <button className="btn soft" onClick={() => setConfirmLeave(false)}>취소</button>
            <button className="btn danger" onClick={() => { groups.leave(group); setConfirmLeave(false) }}>나가기</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function EntryCard({ entry, me, groupId, onRemove, onError }:
  { entry: Entry; me: AppUser; groupId: string; onRemove: () => void; onError: (m: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <article className="card entry">
      <div className="row between">
        <div className="row"><strong className="accent-text">{entry.authorName}</strong><span className="soft small">{displayTime(entry.createdAt)}</span></div>
        {entry.authorUid === me.uid && <button className="btn soft sm" onClick={onRemove} title="삭제">삭제</button>}
      </div>
      <p className="text">{entry.text}</p>
      <div><button className="btn soft sm" onClick={() => setOpen(!open)}>{open ? '댓글 접기' : '💬 댓글'}</button></div>
      {open && <Comments groupId={groupId} entryId={entry.id} me={me} onError={onError} />}
    </article>
  )
}

function Comments({ groupId, entryId, me, onError }: { groupId: string; entryId: string; me: AppUser; onError: (m: string) => void }) {
  const s = useComments(groupId, entryId, me, onError)
  const [draft, setDraft] = useState('')
  const send = async () => { if (await s.add(draft)) setDraft('') }
  return (
    <div className="comments">
      {s.comments.map((c) => (
        <div className="comment" key={c.id}>
          <strong className="accent-text small">{c.authorName}</strong>
          <span className="grow">{c.text}</span>
          {c.authorUid === me.uid && <button className="btn soft xs" onClick={() => s.remove(c)} aria-label="삭제">✕</button>}
        </div>
      ))}
      <form className="row" onSubmit={(e) => { e.preventDefault(); send() }}>
        <input className="input grow" placeholder="따뜻한 댓글을 남겨보세요" maxLength={MAX_LENGTH}
          value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn accent sm" disabled={!draft.trim()}>등록</button>
      </form>
    </div>
  )
}

function InviteModal({ group, groups, onClose }: { group: Group; groups: Groups; onClose: () => void }) {
  const [email, setEmail] = useState('')
  const live = groups.groups.find((g) => g.id === group.id) ?? group
  const send = async () => { if (await groups.invite(email, live)) setEmail('') }
  return (
    <Modal onClose={onClose}>
      <h2 className="title">친구 초대</h2>
      <p className="soft">친구의 Google 계정 이메일을 입력하면, 그 계정으로 로그인했을 때 초대가 보여요.</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); send() }}>
        <input autoFocus type="email" className="input grow" placeholder="friend@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn accent">초대</button>
      </form>
      {live.invitedEmails.length > 0 && <>
        <div className="label">대기 중</div>
        {live.invitedEmails.map((e) => (
          <div className="row between" key={e}>
            <span className="ellipsis">{e}</span>
            <button className="btn soft sm" onClick={() => groups.cancelInvite(e, live)}>취소</button>
          </div>
        ))}
      </>}
      <div className="row end"><button className="btn accent" onClick={onClose}>닫기</button></div>
    </Modal>
  )
}
