// Proxies WhatsApp notifications through CallMeBot server-side, so the phone
// number and API key never reach the client bundle (they were previously
// inlined as VITE_ env vars, exposing them to anyone who opened devtools).
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" })
  }

  const text = typeof req.body?.text === "string" ? req.body.text.slice(0, 2000) : ""
  if (!text) {
    return res.status(400).json({ error: "Missing text" })
  }

  const phone  = process.env.CALLMEBOT_PHONE
  const apikey = process.env.CALLMEBOT_APIKEY
  if (!phone || !apikey) {
    return res.status(500).json({ error: "Notification service not configured" })
  }

  let whatsappOk = false
  try {
    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(apikey)}`
    const whatsappRes = await fetch(url)
    const body = await whatsappRes.text()
    // CallMeBot almost always replies with HTTP 200 even when it fails (bad API
    // key, rate-limited, session expired) — the only reliable signal is the
    // response text, which contains "Error" on every failure mode it has.
    whatsappOk = whatsappRes.ok && !/error/i.test(body)
  } catch {
    whatsappOk = false
  }

  if (whatsappOk) {
    return res.status(200).json({ ok: true })
  }

  // WhatsApp failed — fall back to an email alert so a failed/rate-limited
  // CallMeBot call doesn't mean the owner never hears about a new order/RSVP.
  const emailOk = await sendOwnerAlertEmail(text).catch(() => false)
  return res.status(emailOk ? 200 : 502).json({ ok: emailOk, whatsapp: false, email: emailOk })
}

async function sendOwnerAlertEmail(message) {
  const serviceId = process.env.VITE_EMAILJS_SERVICE_ID
  const templateId = process.env.EMAILJS_OWNER_ALERT_TEMPLATE_ID
  const privateKey = process.env.EMAILJS_PRIVATE_KEY
  const publicKey = process.env.VITE_EMAILJS_PUBLIC_KEY
  if (!serviceId || !templateId || !privateKey || !publicKey) return false

  const res = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      service_id: serviceId,
      template_id: templateId,
      user_id: publicKey,
      accessToken: privateKey,
      template_params: { message },
    }),
  })
  return res.ok
}
