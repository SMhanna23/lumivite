export const GA_MEASUREMENT_ID = "G-517MWCJL47"
export const META_PIXEL_ID = "4465494570336377"
export const CONSENT_KEY = "lumivite_cookie_consent"

let gaLoaded = false
let pixelLoaded = false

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

// Was previously an unconditional inline script in index.html, tracking
// every visitor regardless of cookie consent -- inconsistent with Google
// Analytics, which already waits for Accept. Now both wait the same way.
export function loadMetaPixel() {
  if (pixelLoaded || typeof window === "undefined") return
  pixelLoaded = true

  /* eslint-disable */
  !function(f,b,e,v,n,t,s)
  {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};
  if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
  n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];
  s.parentNode.insertBefore(t,s)}(window, document,'script',
  'https://connect.facebook.net/en_US/fbevents.js')
  /* eslint-enable */

  window.fbq("init", META_PIXEL_ID)
  window.fbq("track", "PageView")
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
