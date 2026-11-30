import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

// 설정값은 소스에 두지 않고 web/.env 에서 읽습니다. (web/.env.example 참고)
// 웹 API 키는 빌드된 파일에 포함되어 공개되므로, Google Cloud Console 에서 HTTP 리퍼러 제한을 꼭 걸어 두세요.
const env = import.meta.env
const projectId = env.VITE_FIREBASE_PROJECT_ID || ''

// 설정이 비어 있으면 App 이 안내 화면을 보여줍니다.
export const configMissing = !env.VITE_FIREBASE_API_KEY || !projectId

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || 'missing',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
  projectId: projectId || 'missing',
  appId: env.VITE_FIREBASE_APP_ID || undefined,
})

export const auth = getAuth(app)
export const db = getFirestore(app)
export const googleProvider = new GoogleAuthProvider()
