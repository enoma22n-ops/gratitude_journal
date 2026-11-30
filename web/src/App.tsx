import { useAuth } from './data'
import Login from './components/Login'
import Main from './components/Main'

export default function App() {
  const auth = useAuth()
  if (auth.loading) return <div className="center"><div className="spinner" /></div>
  if (!auth.user) return <Login error={auth.error} onSignIn={auth.signIn} />
  return <Main key={auth.user.uid} me={auth.user} onSignOut={auth.signOut} />
}
