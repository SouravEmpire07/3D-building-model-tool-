'use client'

// Deterministic, cookie-independent device fingerprint. Derived from stable device
// signals (UA, languages, hardware, screen, timezone, canvas + WebGL renderer) and
// hashed, so it stays the same across cookie/localStorage clearing, incognito, and
// refresh. Best-effort identity — NOT unspoofable; the server combines it with IP,
// phone and CAPTCHA. Swap in FingerprintJS Pro for stronger device identification.

let cached: string | null = null

export async function getDeviceId(): Promise<string> {
  if (cached) return cached
  if (typeof window === 'undefined') return ''

  const signals: string[] = []
  try {
    const nav = window.navigator
    signals.push(nav.userAgent || '')
    signals.push((nav.languages ? Array.from(nav.languages) : [nav.language]).join(','))
    signals.push(String(nav.hardwareConcurrency || ''))
    signals.push(String((nav as Navigator & { deviceMemory?: number }).deviceMemory || ''))
    const s = window.screen
    signals.push(`${s.width}x${s.height}x${s.colorDepth}`)
    signals.push(String(new Date().getTimezoneOffset()))
    signals.push(Intl.DateTimeFormat().resolvedOptions().timeZone || '')
    signals.push(canvasFingerprint())
    signals.push(webglFingerprint())
  } catch {
    // partial signals still yield a usable, stable id
  }

  cached = await sha256Hex(signals.join('|'))
  return cached
}

function canvasFingerprint(): string {
  try {
    const c = document.createElement('canvas')
    c.width = 240
    c.height = 60
    const ctx = c.getContext('2d')
    if (!ctx) return ''
    ctx.textBaseline = 'top'
    ctx.font = "14px 'Arial'"
    ctx.fillStyle = '#f60'
    ctx.fillRect(125, 1, 62, 20)
    ctx.fillStyle = '#069'
    ctx.fillText('NAVA-pdim-fp', 2, 15)
    ctx.fillStyle = 'rgba(102,204,0,0.7)'
    ctx.fillText('NAVA-pdim-fp', 4, 17)
    return c.toDataURL()
  } catch {
    return ''
  }
}

function webglFingerprint(): string {
  try {
    const c = document.createElement('canvas')
    const gl = (c.getContext('webgl') || c.getContext('experimental-webgl')) as WebGLRenderingContext | null
    if (!gl) return ''
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    if (!dbg) return ''
    return [
      gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL),
      gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL),
    ].join('~')
  } catch {
    return ''
  }
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input)
  const buf = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
