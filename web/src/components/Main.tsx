import { useEffect, useState } from 'react'
import { useGroups } from '../data'
import type { AppUser } from '../types'
import Modal from './Modal'
import GroupView from './GroupView'

export default function Main({ me, onSignOut }: { me: AppUser; onSignOut: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const g = useGroups(me, setError)
  const [selection, setSelection] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [newGroup, setNewGroup] = useState<string | null>(null)

  useEffect(() => {
    if (!selection || !g.groups.some((x) => x.id === selection)) setSelection(g.groups[0]?.id ?? null)
  }, [g.groups, selection])

  const selected = g.groups.find((x) => x.id === selection)

  return (
    <div className="app">
      <header className="topbar">
        <button className="btn soft" onClick={() => setMenuOpen(true)} aria-label="메뉴">☰</button>
        <span className="title">{selected?.name ?? '🌿 감사일기'}</span>
      </header>

      {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand title">🌿 감사일기</div>
        <div className="side-scroll">
          {g.invitations.length > 0 && <>
            <div className="label">받은 초대</div>
            {g.invitations.map((inv) => (
              <div className="card mini" key={inv.id}>
                <strong>{inv.name}</strong>
                <div className="row">
                  <button className="btn accent sm" onClick={() => g.accept(inv)}>수락</button>
                  <button className="btn soft sm" onClick={() => g.decline(inv)}>거절</button>
                </div>
              </div>
            ))}
          </>}
          <div className="label">내 그룹</div>
          {g.groups.map((x) => (
            <button key={x.id} className={`group-item ${x.id === selection ? 'active' : ''}`}
              onClick={() => { setSelection(x.id); setMenuOpen(false) }}>
              <span className="ellipsis">{x.name}</span>
              <span className="soft small">{x.memberUids.length}</span>
            </button>
          ))}
          <button className="btn soft sm new" onClick={() => setNewGroup('')}>＋ 새 그룹 만들기</button>
        </div>
        <div className="me">
          <div className="ellipsis">
            <div className="name">{me.name}</div>
            <div className="soft tiny ellipsis">{me.email}</div>
          </div>
          <button className="btn soft sm" onClick={onSignOut} title="로그아웃">로그아웃</button>
        </div>
      </aside>

      <main className="content">
        {selected
          ? <GroupView key={selected.id} group={selected} me={me} groups={g} onError={setError} />
          : <div className="center empty">
              <div className="emoji">🌱</div>
              <p className="soft">{g.groups.length === 0 ? '첫 그룹을 만들어 친구를 초대해 보세요' : '그룹을 선택해 주세요'}</p>
            </div>}
      </main>

      {newGroup !== null && (
        <Modal onClose={() => setNewGroup(null)}>
          <h2 className="title">새 그룹</h2>
          <form className="row" onSubmit={(e) => { e.preventDefault(); g.createGroup(newGroup); setNewGroup(null) }}>
            <input autoFocus className="input grow" placeholder="그룹 이름" maxLength={50}
              value={newGroup} onChange={(e) => setNewGroup(e.target.value)} />
            <button className="btn accent" disabled={!newGroup.trim()}>만들기</button>
          </form>
        </Modal>
      )}
      {error && (
        <Modal onClose={() => setError(null)}>
          <h2 className="title">알림</h2>
          <p className="soft">{error}</p>
          <div className="row end"><button className="btn accent" onClick={() => setError(null)}>확인</button></div>
        </Modal>
      )}
    </div>
  )
}
