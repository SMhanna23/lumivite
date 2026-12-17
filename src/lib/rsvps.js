import { collection, query, where, getDocs, doc, updateDoc } from "firebase/firestore"
import { db } from "../firebase"

// RSVPs used to be matched to a wedding purely by its display name text
// ("Groom & Bride"). If the owner later fixes a typo in that name, every RSVP
// submitted before the edit becomes invisible — it's still in Firestore, just
// no longer matches the new name text. RSVPs are now also tagged with the
// invitation's stable `slug` at submission time, which doesn't change when
// the name does. This fetches by slug (reliable) and by the current name text
// (for RSVPs submitted before this fix existed), merges the results, and
// opportunistically backfills `slug` onto any legacy doc that's missing it —
// so once a wedding's RSVPs have been loaded once, they stay findable by slug
// even if the name changes again later.
export async function fetchRsvpsForWedding(slug, weddingName) {
  const [bySlugSnap, byNameSnap] = await Promise.all([
    slug ? getDocs(query(collection(db, "rsvps"), where("slug", "==", slug))) : Promise.resolve({ docs: [] }),
    getDocs(query(collection(db, "rsvps"), where("wedding", "==", weddingName))),
  ])

  const merged = new Map()
  for (const d of [...bySlugSnap.docs, ...byNameSnap.docs]) {
    merged.set(d.id, { id: d.id, ...d.data() })
  }

  if (slug) {
    const toBackfill = byNameSnap.docs.filter(d => !d.data().slug)
    if (toBackfill.length > 0) {
      Promise.all(toBackfill.map(d => updateDoc(doc(db, "rsvps", d.id), { slug }))).catch(() => {})
    }
  }

  return [...merged.values()]
}
