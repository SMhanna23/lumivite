export default function Privacy() {
  return (
    <div className="min-h-screen bg-[#0c0b09] text-white px-6 py-16" style={{ fontFamily: "'Jost', sans-serif" }}>
      <div className="max-w-2xl mx-auto">
        <p className="text-[#c9a96e] tracking-[0.3em] text-xs uppercase mb-3">Lumivite</p>
        <h1 className="font-serif text-3xl mb-8">Privacy Policy</h1>

        <div className="space-y-6 text-white/60 text-sm leading-relaxed">
          <p>Last updated {new Date().toLocaleDateString("en-GB", { year: "numeric", month: "long" })}.</p>

          <section>
            <h2 className="text-white font-medium mb-2">What we collect</h2>
            <p>
              When you order an invitation, we collect the details you give us (names, event date,
              venue, photos, contact info) to build and deliver it. When guests RSVP or upload photos
              to a memory wall, we store what they submit so the couple can see it.
            </p>
          </section>

          <section>
            <h2 className="text-white font-medium mb-2">Cookies & analytics</h2>
            <p>
              We use cookies from Google Analytics (if you accept our cookie banner) to understand how
              visitors use our site — which pages are viewed, roughly where from, and on what device —
              so we can improve it. We also use the Meta (Facebook/Instagram) Pixel to measure how
              people find us through our social ads. None of this is sold to third parties.
            </p>
          </section>

          <section>
            <h2 className="text-white font-medium mb-2">Your choices</h2>
            <p>
              You can decline analytics cookies using the banner shown on your first visit, or clear
              your browser's cookies/local storage at any time to reset your choice. Declining doesn't
              affect your ability to use the site or order an invitation.
            </p>
          </section>

          <section>
            <h2 className="text-white font-medium mb-2">Contact</h2>
            <p>
              Questions about your data? Reach out to us directly via WhatsApp or the contact details
              on our homepage.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
