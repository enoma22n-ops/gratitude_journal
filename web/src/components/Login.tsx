export default function Login({ error, onSignIn }: { error: string | null; onSignIn: () => void }) {
  return (
    <div className="center login">
      <div className="emoji">🌿</div>
      <h1 className="title big">감사일기</h1>
      <p className="soft">하루에 세 가지, 친구와 함께<br />고마운 마음을 나눠요</p>
      <button className="btn accent lg" onClick={onSignIn}>Google로 계속하기</button>
      {error && <p className="error">{error}</p>}
    </div>
  )
}
