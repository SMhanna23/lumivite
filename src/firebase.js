import { initializeApp } from "firebase/app"
import { getFirestore } from "firebase/firestore"
import { getAuth, setPersistence, browserLocalPersistence } from "firebase/auth"
import { getStorage } from "firebase/storage"
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check"

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

const app = initializeApp(firebaseConfig)
// A second, separately-named Firebase App instance (same project) so the
// owner's /admin login and a venue's Partner Portal login each get their own
// independent Auth state — signing into one never signs the other in or out,
// whether that's in the same tab or a different one. Previously this
// isolation came from session-only persistence, which also meant the login
// was lost the moment iOS/Chrome reclaimed a backgrounded tab. Separate App
// instances give the same isolation while allowing durable local persistence.
const venueApp = initializeApp(firebaseConfig, "venue")

const appCheckConfig = {
  provider: new ReCaptchaV3Provider(import.meta.env.VITE_RECAPTCHA_SITE_KEY),
  isTokenAutoRefreshEnabled: true,
}
initializeAppCheck(app, appCheckConfig)
initializeAppCheck(venueApp, appCheckConfig)

export const db = getFirestore(app)
export const auth = getAuth(app)
export const venueAuth = getAuth(venueApp)
export const storage = getStorage(app)

setPersistence(auth, browserLocalPersistence)
setPersistence(venueAuth, browserLocalPersistence)