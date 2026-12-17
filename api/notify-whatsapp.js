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
    whatsappOk = whatsappRes.ok && !/error/i.test(body)
  } catch {
    whatsappOk = false
  }

  // Email is sent every time, not just when WhatsApp looks like it failed —
  // CallMeBot can report success ("Message queued...") while silently never
  // actually delivering the WhatsApp message (an expired bot session, for
  // example), so its response can't be trusted as the only signal. Email is
  // the one channel here that reliably confirms delivery either way.
  const emailResult = await sendOwnerAlertEmail(text).catch(e => ({ ok: false, error: String(e) }))
  const emailOk = emailResult.ok
  return res.status(whatsappOk || emailOk ? 200 : 502).json({
    ok: whatsappOk || emailOk,
    whatsapp: whatsappOk,
    email: emailOk,
    // TEMPORARY debug detail — remove once the email path is confirmed working.
    emailDebug: emailOk ? undefined : emailResult,
  })
}

async function sendOwnerAlertEmail(message) {
  const serviceId = process.env.VITE_EMAILJS_SERVICE_ID
  const templateId = process.env.EMAILJS_OWNER_ALERT_TEMPLATE_ID
  const privateKey = process.env.EMAILJS_PRIVATE_KEY
  const publicKey = process.env.VITE_EMAILJS_PUBLIC_KEY
  if (!serviceId || !templateId || !privateKey || !publicKey) {
    return { ok: false, error: "missing-env", have: { serviceId: !!serviceId, templateId: !!templateId, privateKey: !!privateKey, publicKey: !!publicKey } }
  }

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
  if (res.ok) return { ok: true }
  const body = await res.text().catch(() => "")
  return { ok: false, status: res.status, body: body.slice(0, 500) }
}
