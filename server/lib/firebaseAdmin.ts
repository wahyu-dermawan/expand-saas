import type { App, ServiceAccount } from 'firebase-admin/app'
import type { Auth } from 'firebase-admin/auth'
import type { Firestore } from 'firebase-admin/firestore'
import { getHeader, HttpError, type ApiRequest } from './http.js'

export interface DecodedCaller {
  uid: string
  email?: string
  name?: string
}

export interface AuthVerifier {
  verifyIdToken(token: string): Promise<{ uid: string; email?: string; name?: string }>
}

function parseServiceAccountJson(raw: string): ServiceAccount {
  const trimmed = raw.trim()
  let parsed: Record<string, unknown>

  try {
    parsed = JSON.parse(trimmed) as Record<string, unknown>
  } catch {
    const decoded = Buffer.from(trimmed, 'base64').toString('utf8')
    parsed = JSON.parse(decoded) as Record<string, unknown>
  }

  if (typeof parsed.private_key === 'string') {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n')
  }

  return parsed as unknown as ServiceAccount
}

let cachedApp: App | undefined

export async function getAdminApp(): Promise<App> {
  if (cachedApp) {
    return cachedApp
  }

  const { applicationDefault, cert, getApps, initializeApp } = await import('firebase-admin/app')

  const existing = getApps()
  if (existing.length > 0) {
    cachedApp = existing[0]!
    return cachedApp
  }

  const jsonEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (jsonEnv && jsonEnv.trim()) {
    const serviceAccount = parseServiceAccountJson(jsonEnv)
    const projectId =
      process.env.FIREBASE_PROJECT_ID ||
      (serviceAccount as unknown as { project_id?: string }).project_id
    cachedApp = initializeApp({
      credential: cert(serviceAccount),
      ...(projectId ? { projectId } : {}),
    })
    return cachedApp
  }

  const projectId = process.env.FIREBASE_PROJECT_ID
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL
  const privateKey = process.env.FIREBASE_PRIVATE_KEY

  if (projectId && clientEmail && privateKey) {
    cachedApp = initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, '\n'),
      }),
      projectId,
    })
    return cachedApp
  }

  cachedApp = initializeApp({
    credential: applicationDefault(),
    ...(projectId ? { projectId } : {}),
  })
  return cachedApp
}

export async function getAdminDb(): Promise<Firestore> {
  const app = await getAdminApp()
  const { getFirestore } = await import('firebase-admin/firestore')
  return getFirestore(app)
}

export async function getAdminAuth(): Promise<Auth> {
  const app = await getAdminApp()
  const { getAuth } = await import('firebase-admin/auth')
  return getAuth(app)
}

export async function verifyBearerToken(
  req: ApiRequest,
  authOverride?: AuthVerifier,
): Promise<DecodedCaller> {
  const authHeader = getHeader(req, 'authorization')
  if (!authHeader) {
    throw new HttpError(401, 'unauthorized', 'Missing Authorization header')
  }

  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim())
  if (!match || !match[1]) {
    throw new HttpError(401, 'unauthorized', 'Invalid Authorization header format')
  }

  const token = match[1].trim()
  if (!token) {
    throw new HttpError(401, 'unauthorized', 'Empty Bearer token')
  }

  const auth = authOverride ?? (await getAdminAuth())
  try {
    const decoded = await auth.verifyIdToken(token)
    return {
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : undefined,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
    }
  } catch {
    throw new HttpError(401, 'invalid_token', 'Invalid or expired Firebase ID token')
  }
}
