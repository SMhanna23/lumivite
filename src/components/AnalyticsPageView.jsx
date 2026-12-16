import { useEffect, useRef } from "react"
import { useLocation } from "react-router-dom"
import { trackPageView } from "../lib/analytics"

export default function AnalyticsPageView() {
  const location = useLocation()
  const isFirstRender = useRef(true)

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
    }
    trackPageView(location.pathname + location.search)
  }, [location.pathname, location.search])

  return null
}
