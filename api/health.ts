import type { VercelRequest, VercelResponse } from '@vercel/node'
import { applyCors, handleApiError, requireMethod, sendJson } from '../server/lib/http.js'

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    if (applyCors(req, res)) return
    requireMethod(req, 'GET')
    sendJson(res, 200, {
      ok: true,
      service: 'expense-saas-api',
      timestamp: Date.now(),
    })
  } catch (err) {
    handleApiError(res, err)
  }
}
