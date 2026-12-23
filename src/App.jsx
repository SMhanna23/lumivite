import { useState, useEffect, lazy, Suspense } from "react"
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom"
const Landing = lazy(() => import("./pages/Landing"))
const DarkLuxury = lazy(() => import("./pages/DarkLuxury"))
const GardenRomance = lazy(() => import("./pages/GardenRomance"))
const RoseGoldBlush = lazy(() => import("./pages/RoseGoldBlush"))
const CinematicSandSeal = lazy(() => import("./pages/CinematicSandSeal"))
const Premiere = lazy(() => import("./pages/Premiere"))
const Birthday = lazy(() => import("./pages/Birthday"))
const Occasion = lazy(() => import("./pages/Occasion"))
const Invitation_Live = lazy(() => import("./pages/Invitation_Live"))
const Admin = lazy(() => import("./pages/Admin"))
const Login = lazy(() => import("./pages/Login"))
const Order = lazy(() => import("./pages/Order"))
const Gift = lazy(() => import("./pages/Gift"))
const PlannerOrder = lazy(() => import("./pages/PlannerOrder"))
const Dashboard = lazy(() => import("./pages/Dashboard"))
const DemoDashboard = lazy(() => import("./pages/DemoDashboard"))
const Memories = lazy(() => import("./pages/Memories"))
const MemoriesView = lazy(() => import("./pages/MemoriesView"))
const SeatFinder = lazy(() => import("./pages/SeatFinder"))
const SeatingLink = lazy(() => import("./pages/SeatingLink"))
const MyOrder = lazy(() => import("./pages/MyOrder"))
const PartnerLogin = lazy(() => import("./pages/PartnerLogin"))
const PartnerPortal = lazy(() => import("./pages/PartnerPortal"))
const VendorLink = lazy(() => import("./pages/VendorLink"))
const EventShareLink = lazy(() => import("./pages/EventShareLink"))
const VenueSeatingLink = lazy(() => import("./pages/VenueSeatingLink"))
const VenueSeatFinder = lazy(() => import("./pages/VenueSeatFinder"))
const CheckIn = lazy(() => import("./pages/CheckIn"))
const VenueCheckIn = lazy(() => import("./pages/VenueCheckIn"))
const NotFound = lazy(() => import("./pages/NotFound"))
const Privacy = lazy(() => import("./pages/Privacy"))
import PixelPageView from "./components/PixelPageView"
import AnalyticsPageView from "./components/AnalyticsPageView"
import CookieConsent from "./components/CookieConsent"
import RouteErrorBoundary from "./components/ErrorBoundary"
import { useAuthRole } from "./hooks/useAuthRole"
import { auth as ownerAuth, venueAuth } from "./firebase"

// Opt-in toggles (Add to Calendar, Scratch to Reveal, Tap to Light a Candle)
// default to OFF everywhere so any real invitation missing the field in
// Firestore — e.g. one saved before a toggle existed — stays hidden. Only
// the public demo pages explicitly turn them on, via this override.
const DEMO_FEATURE_OVERRIDE = { addToCalendarEnabled: true, scratchRevealEnabled: true, candlesEnabled: true }

// UX-only guard for the owner's admin app. The real boundary is server-side
// in each /api endpoint (api/_lib/auth.js), which re-checks the same claim.
function AdminRoute({ children }) {
  const { user, role, refresh } = useAuthRole(ownerAuth)
  const [bootstrapping, setBootstrapping] = useState(false)
  const [bootstrapError, setBootstrapError] = useState(false)

  useEffect(() => {
    if (user && role === null && !bootstrapping && !bootstrapError) {
      setBootstrapping(true)
      ;(async () => {
        try {
          const token = await user.getIdToken()
          const res = await fetch("/api/venues?action=claim-owner", { method: "POST", headers: { Authorization: `Bearer ${token}` } })
          if (res.ok) await refresh()
          else setBootstrapError(true)
        } catch {
          setBootstrapError(true)
        } finally {
          setBootstrapping(false)
        }
      })()
    }
  }, [user, role, bootstrapping, bootstrapError, refresh])

  if (user === null) return <Navigate to="/admin/login" />
  if (user === undefined) return <div className="min-h-screen bg-[#0a0806]" />
  if (role === "venue") return <Navigate to="/partner" />
  if (role === "owner") return children
  if (bootstrapError) return (
    <div className="min-h-screen bg-[#0a0806] flex items-center justify-center text-white/50 text-sm px-6 text-center">
      Couldn't verify admin access. Please refresh the page.
    </div>
  )
  return <div className="min-h-screen bg-[#0a0806]" />
}

// UX-only guard for the venue partner portal. Checking `active` here too
// (not just `role`) matters: without it, the moment sign-in succeeds this
// redirects into the portal purely off the claim, racing ahead of
// PartnerLogin's own paused/deleted check and signing them back out a beat
// later with no error ever shown — a paused/deleted token now simply never
// counts as "logged in" for routing purposes in the first place.
function VenueRoute({ children }) {
  const { user, role, active } = useAuthRole(venueAuth)
  if (user === null) return <Navigate to="/partner/login" />
  if (user === undefined || role === null) return <div className="min-h-screen bg-[#0a0806]" />
  if (role !== "venue" || !active) return <Navigate to="/partner/login" />
  return children
}

export default function App() {
  const { user } = useAuthRole(ownerAuth)
  const { user: venueUser, role: venueRole, active: venueActive } = useAuthRole(venueAuth)

  // The Landing page embeds /demo live in an iframe for its hero preview --
  // real guests on an actual phone never see a scrollbar track at all, but
  // a desktop browser renders one inside the iframe since it's still a full
  // desktop browser engine under the hood. Hidden only when actually
  // embedded (see .lumi-embedded in index.css), so visiting any page
  // directly in its own tab is unaffected.
  useEffect(() => {
    if (window.self !== window.top) {
      document.documentElement.classList.add("lumi-embedded")
    }
  }, [])

  return (
    <BrowserRouter>
      <PixelPageView />
      <AnalyticsPageView />
      <CookieConsent />
      <RouteErrorBoundary>
      <Suspense fallback={<div className="min-h-screen bg-[#0a0806]" />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/demo" element={<DarkLuxury override={DEMO_FEATURE_OVERRIDE} />} />
        <Route path="/demo2" element={<GardenRomance override={DEMO_FEATURE_OVERRIDE} />} />
        <Route path="/demo3" element={<RoseGoldBlush override={DEMO_FEATURE_OVERRIDE} />} />
        <Route path="/demo4" element={<CinematicSandSeal override={DEMO_FEATURE_OVERRIDE} />} />
        <Route path="/demo5" element={<Premiere override={DEMO_FEATURE_OVERRIDE} />} />
        <Route path="/demo-birthday" element={<Birthday />} />
        <Route path="/demo-occasion" element={<Occasion />} />
        <Route path="/i/:slug" element={<Invitation_Live />} />
        <Route path="/order" element={<Order />} />
        <Route path="/gift" element={<Gift />} />
        <Route path="/planner-order/:linkId" element={<PlannerOrder />} />
        <Route path="/my-order/:orderId" element={<MyOrder />} />
        <Route path="/dashboard/:slug" element={<Dashboard />} />
        <Route path="/demo-dashboard" element={<DemoDashboard />} />
        <Route path="/memories/:slug" element={<Memories />} />
        <Route path="/memories/:slug/view" element={<MemoriesView />} />
        <Route path="/seat/:slug" element={<SeatFinder />} />
        <Route path="/seating/:slug" element={<SeatingLink />} />
        <Route path="/vendor/:venueId/:eventId" element={<VendorLink />} />
        <Route path="/event/:venueId/:eventId" element={<EventShareLink />} />
        <Route path="/venue-seating/:venueId/:eventId" element={<VenueSeatingLink />} />
        <Route path="/venue-seat/:venueId/:eventId" element={<VenueSeatFinder />} />
        <Route path="/check-in/:slug" element={<CheckIn />} />
        <Route path="/venue-check-in/:venueId/:eventId" element={<VenueCheckIn />} />
        <Route path="/admin/login" element={user ? <Navigate to="/admin" /> : <Login />} />
        <Route path="/admin" element={<AdminRoute><Admin /></AdminRoute>} />
        <Route path="/partner/login" element={venueUser && venueRole === "venue" && venueActive ? <Navigate to="/partner" /> : <PartnerLogin />} />
        <Route path="/partner" element={<VenueRoute><PartnerPortal /></VenueRoute>} />
        {/* Old paths from before the Event Partner Portal rename — keep working for any link already sent out. */}
        <Route path="/venue/login" element={<Navigate to="/partner/login" />} />
        <Route path="/venue" element={<Navigate to="/partner" />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
      </RouteErrorBoundary>
    </BrowserRouter>
  )
}
