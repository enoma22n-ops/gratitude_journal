import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

// 웹 앱 설정값은 공개되어도 안전합니다. 데이터 보호는 firestore.rules 가 담당합니다.
// 기본값은 기존 macOS 앱과 같은 Firebase 프로젝트입니다.
const env = import.meta.env
const projectId = env.VITE_FIREBASE_PROJECT_ID || 'gratitude-journal-f79dc'

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyA4AeZ1nIgvlHi2fFvnNEOb1lZeGXvMw94',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
  projectId,
  appId: env.VITE_FIREBASE_APP_ID || undefined,
  messagingSenderId: '520178150699',
})

export const auth = getAuth(app)
export const db = getFirestore(app)
export const googleProvider = new GoogleAuthProvider()
