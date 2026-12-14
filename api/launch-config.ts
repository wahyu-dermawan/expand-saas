import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleGetLaunchConfig } from '../server/handlers/billingHandlers.js'

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  await handleGetLaunchConfig(req, res)
}
