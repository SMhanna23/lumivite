import { useState, useEffect } from "react"
import { onAuthStateChanged } from "firebase/auth"

// UX-only route-guard info — NOT a security boundary. The real check lives
// server-side in each /api endpoint (api/_lib/auth.js), which reads the same
// custom claim from the verified ID token.
//
// `auth` is the specific Firebase Auth instance to watch — the owner's
// /admin login and a venue's Partner Portal login each have their own
// (`auth` / `venueAuth` from ../firebase) so one signing in/out never
// affects the other's state.
//
// Returns { user, role, venueId, active } where:
//   user === undefined  -> still loading
//   user === null       -> signed out
//   role is "owner" | "venue" | null (null while loading or signed out)
//   active is false only for a venue claim whose account has been paused or
//   deleted (api/venues.js keeps this claim in sync on every status change
//   and on delete) — checked here too, not just server-side, so routing
//   never treats a paused/deleted login as valid and redirects into the
//   portal before the slower paused/deleted check can catch up.
export function useAuthRole(auth) {
  const [state, setState] = useState({ user: undefined, role: null, venueId: null, active: true })

  const load = async (u) => {
    if (!u) { setState({ user: null, role: null, venueId: null, active: true }); return }
    try {
      // Force a real refresh, not the SDK's cached token — a tab that was
      // already holding a session from before an account got paused would
      // otherwise keep reading that session's stale (still-active) claims
      // and never notice the change.
      const result = await u.getIdTokenResult(true)
      setState({ user: u, role: result.claims.role || null, venueId: result.claims.venueId || null, active: result.claims.active !== false })
    } catch {
      setState({ user: u, role: null, venueId: null, active: true })
    }
  }

  useEffect(() => {
    return onAuthStateChanged(auth, load)
  }, [auth])

  // Re-reads the ID token (forcing a refresh first) and updates role/venueId —
  // call after an action that changes the current user's custom claims
  // (e.g. the one-time owner claim bootstrap) since onAuthStateChanged does
  // not refire on a token refresh by itself.
  const refresh = async () => {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken(true)
      await load(auth.currentUser)
    }
  }

  return { ...state, refresh }
}
