import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleUnpair } from '../../server/handlers/coupleHandlers.js'

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  await handleUnpair(req, res)
}
