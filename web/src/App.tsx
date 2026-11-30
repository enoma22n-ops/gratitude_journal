import { useAuth } from './data'
import { configMissing } from './firebase'
import Login from './components/Login'
import Main from './components/Main'

export default function App() {
  if (configMissing) return <SetupRequired />
  return <Authed />
}

function Authed() {
  const auth = useAuth()
  if (auth.loading) return <div className="center"><div className="spinner" /></div>
  if (!auth.user) return <Login error={auth.error} onSignIn={auth.signIn} />
  return <Main key={auth.user.uid} me={auth.user} onSignOut={auth.signOut} />
}

function SetupRequired() {
  return (
    <div className="center">
      <div className="card" style={{ maxWidth: 460, textAlign: 'left' }}>
        <h2 className="title">Firebase 설정이 필요해요</h2>
        <p className="soft" style={{ marginTop: 8 }}>
          <code>web/.env</code> 파일에 Firebase 웹 앱 설정을 넣은 뒤 다시 실행해 주세요.
          <code>web/.env.example</code> 과 README 를 참고하세요.
        </p>
      </div>
    </div>
  )
}
