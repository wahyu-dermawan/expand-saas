import { describe, it, expect, afterEach } from 'vitest'
import { applyCors, HttpError, parseJsonBody, requireMethod } from '../lib/http.js'
import healthHandler from '../../api/health.js'
import { createMockReqRes } from './inMemoryAdmin.js'

const origAllowed = process.env.ALLOWED_ORIGINS

afterEach(() => {
  if (origAllowed === undefined) {
    delete process.env.ALLOWED_ORIGINS
  } else {
    process.env.ALLOWED_ORIGINS = origAllowed
  }
})

describe('CORS, HTTP Helpers & Health Endpoint', () => {
  it('echoes allowed production and localhost origins and omits disallowed origins', () => {
    for (const origin of [
      'https://expense-saas-kita.web.app',
      'https://expense-saas-kita.firebaseapp.com',
      'http://localhost:5173',
      'http://127.0.0.1:4173',
    ]) {
      const { req, res } = createMockReqRes({
        method: 'GET',
        headers: { origin },
      })
      const ended = applyCors(req, res)
      expect(ended).toBe(false)
      expect(res.headers['access-control-allow-origin']).toBe(origin)
      expect(res.headers['vary']).toBe('Origin')
    }

    const { req: badReq, res: badRes } = createMockReqRes({
      method: 'GET',
      headers: { origin: 'https://evil.example.com' },
    })
    applyCors(badReq, badRes)
    expect(badRes.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('supports ALLOWED_ORIGINS env override and responds 204 on OPTIONS preflight', () => {
    process.env.ALLOWED_ORIGINS = 'https://staging.example.com, https://preview.example.com'
    const { req, res } = createMockReqRes({
      method: 'OPTIONS',
      headers: { Origin: 'https://preview.example.com' },
    })
    const handled = applyCors(req, res)
    expect(handled).toBe(true)
    expect(res.statusCode).toBe(204)
    expect(res.ended).toBe(true)
    expect(res.headers['access-control-allow-origin']).toBe('https://preview.example.com')
  })

  it('validates HTTP method and JSON body parsing', () => {
    const { req: getReq } = createMockReqRes({ method: 'GET' })
    expect(() => requireMethod(getReq, 'POST')).toThrow(HttpError)

    const { req: strReq } = createMockReqRes({ method: 'POST', body: '{"code":"ABCD23"}' })
    expect(parseJsonBody(strReq)).toEqual({ code: 'ABCD23' })

    const { req: bufReq } = createMockReqRes({
      method: 'POST',
      body: Buffer.from('{"ok":true}', 'utf8'),
    })
    expect(parseJsonBody(bufReq)).toEqual({ ok: true })

    const { req: badJson } = createMockReqRes({ method: 'POST', body: '{bad-json' })
    expect(() => parseJsonBody(badJson)).toThrow(HttpError)
  })

  it('api/health returns 200 on GET, 204 on OPTIONS, and 405 on POST', async () => {
    const { req: getReq, res: getRes } = createMockReqRes({
      method: 'GET',
      headers: { origin: 'https://expense-saas-kita.web.app' },
    })
    await healthHandler(getReq as never, getRes as never)
    expect(getRes.statusCode).toBe(200)
    expect(getRes.body).toMatchObject({ ok: true, service: 'expense-saas-api' })

    const { req: optReq, res: optRes } = createMockReqRes({
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:5173' },
    })
    await healthHandler(optReq as never, optRes as never)
    expect(optRes.statusCode).toBe(204)

    const { req: postReq, res: postRes } = createMockReqRes({ method: 'POST' })
    await healthHandler(postReq as never, postRes as never)
    expect(postRes.statusCode).toBe(405)
  })
})
