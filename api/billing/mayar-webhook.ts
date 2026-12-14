import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleMayarWebhook } from '../../server/handlers/billingHandlers.js'

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  await handleMayarWebhook(req, res)
}
