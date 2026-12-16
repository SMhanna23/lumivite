export const GA_MEASUREMENT_ID = "G-517MWCJL47"
export const CONSENT_KEY = "lumivite_cookie_consent"

let gaLoaded = false

export function loadGoogleAnalytics() {
  if (gaLoaded || typeof window === "undefined") return
  gaLoaded = true

  window.dataLayer = window.dataLayer || []
  function gtag() { window.dataLayer.push(arguments) }
  window.gtag = gtag

  const script = document.createElement("script")
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`
  document.head.appendChild(script)

  gtag("js", new Date())
  // send_page_view is off here because this is a single-page app — route
  // changes don't reload the page, so page views are sent manually instead
  // (see trackPageView), otherwise every visit would only ever log one view.
  gtag("config", GA_MEASUREMENT_ID, { send_page_view: false })
}

export function trackPageView(path) {
  if (typeof window.gtag === "function") {
    window.gtag("event", "page_view", { page_path: path })
  }
}

export function getConsent() {
  try {
    return localStorage.getItem(CONSENT_KEY)
  } catch {
    return null
  }
}

export function setConsent(value) {
  try {
    localStorage.setItem(CONSENT_KEY, value)
  } catch {
    // ignore — e.g. private browsing mode blocking localStorage
  }
}
