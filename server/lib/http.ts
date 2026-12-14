import type { IncomingHttpHeaders } from 'node:http'

export interface ApiRequest {
  method?: string
  url?: string
  headers: IncomingHttpHeaders | Record<string, string | string[] | undefined>
  body?: unknown
  rawBody?: string | Buffer
  query?: Record<string, string | string[] | undefined>
}

export interface ApiResponse {
  statusCode: number
  setHeader(name: string, value: string | number | readonly string[]): unknown
  status(code: number): ApiResponse
  json(body: unknown): unknown
  send?(body: unknown): unknown
  end(chunk?: unknown): unknown
}

export class HttpError extends Error {
  readonly statusCode: number
  readonly code: string
  readonly details?: unknown

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'HttpError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
  }
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://expense-saas-kita.web.app',
  'https://expense-saas-kita.firebaseapp.com',
]

export function getHeader(req: ApiRequest, name: string): string | undefined {
  const target = name.toLowerCase()
  for (const [key, value] of Object.entries(req.headers ?? {})) {
    if (key.toLowerCase() !== target) continue
    if (Array.isArray(value)) return value[0]
    if (typeof value === 'string') return value
  }
  return undefined
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return false
  if (DEFAULT_ALLOWED_ORIGINS.includes(origin)) return true

  try {
    const parsed = new URL(origin)
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true
    }
  } catch {
    return false
  }

  const extra = process.env.ALLOWED_ORIGINS
  if (extra) {
    const list = extra
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    if (list.includes(origin)) return true
  }

  return false
}

/**
 * Applies CORS headers and handles OPTIONS preflight requests.
 * Returns true if the request was an OPTIONS preflight and has been ended.
 */
export function applyCors(req: ApiRequest, res: ApiResponse): boolean {
  const origin = getHeader(req, 'origin')
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Callback-Token, X-Mayar-Signature',
  )
  res.setHeader('Access-Control-Max-Age', '86400')

  if ((req.method ?? '').toUpperCase() === 'OPTIONS') {
    res.status(204).end()
    return true
  }
  return false
}

export function requireMethod(req: ApiRequest, allowed: string | string[]): void {
  const method = (req.method ?? 'GET').toUpperCase()
  const list = (Array.isArray(allowed) ? allowed : [allowed]).map((m) => m.toUpperCase())
  if (!list.includes(method)) {
    throw new HttpError(405, 'method_not_allowed', `Method ${method} not allowed`)
  }
}

export function parseJsonBody<T = Record<string, unknown>>(req: ApiRequest): T {
  const raw = req.body
  if (raw === undefined || raw === null) {
    return {} as T
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return {} as T
    try {
      return JSON.parse(trimmed) as T
    } catch {
      throw new HttpError(400, 'invalid_json', 'Invalid JSON request body')
    }
  }
  if (Buffer.isBuffer(raw)) {
    const trimmed = raw.toString('utf8').trim()
    if (!trimmed) return {} as T
    try {
      return JSON.parse(trimmed) as T
    } catch {
      throw new HttpError(400, 'invalid_json', 'Invalid JSON request body')
    }
  }
  if (typeof raw === 'object') {
    return raw as T
  }
  throw new HttpError(400, 'invalid_body', 'Invalid request body')
}

export function sendJson(res: ApiResponse, statusCode: number, payload: unknown): void {
  res.status(statusCode).json(payload)
}

export function handleApiError(res: ApiResponse, err: unknown): void {
  if (err instanceof HttpError) {
    const body: Record<string, unknown> = {
      error: err.code,
      message: err.message,
    }
    if (err.details !== undefined) {
      body.details = err.details
    }
    sendJson(res, err.statusCode, body)
    return
  }
  console.error('[expense-saas-api]', err)
  sendJson(res, 500, {
    error: 'internal_error',
    message: 'Internal server error',
  })
}
