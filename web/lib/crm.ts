export interface CRMLeadPayload {
  source: 'nava_website'
  type: 'callback_request' | 'site_visit'
  internal_id: string
  submitted_at: string
  contact: {
    name: string
    phone: string
    job_title?: string | null
  }
  preference?: {
    date?: string | null
    time_slot?: string | null
  }
  property?: {
    project_name?: string | null
    phase_name?: string | null
    plot_identifier?: string | null
  }
}

// TODO: Replace stub with real CRM integration once CRM_API_BASE_URL and CRM_API_KEY are confirmed
export async function pushLeadToCRM(
  payload: CRMLeadPayload,
): Promise<{ success: boolean }> {
  const baseUrl = process.env.CRM_API_BASE_URL
  const apiKey = process.env.CRM_API_KEY

  if (!baseUrl || !apiKey) {
    return { success: false }
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)

  try {
    const res = await fetch(`${baseUrl}/leads`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    return { success: res.ok }
  } catch {
    return { success: false }
  } finally {
    clearTimeout(timeout)
  }
}
