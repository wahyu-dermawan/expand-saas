import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type {
  BillingInfo,
  Category,
  CoupleInfo,
  Pocket,
  Transaction,
  UserDoc,
  UserProfile,
  UserSettings,
} from '../../src/types/models'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

export const PROJECT_ROOT = path.resolve(__dirname, '../..')

export function resolveFromRoot(relPath: string): string {
  return path.resolve(PROJECT_ROOT, relPath)
}

export function fileExistsFromRoot(relPath: string): boolean {
  return fs.existsSync(resolveFromRoot(relPath))
}

export function readTextFromRoot(relPath: string): string {
  return fs.readFileSync(resolveFromRoot(relPath), 'utf8')
}

export function readBufferFromRoot(relPath: string): Buffer {
  return fs.readFileSync(resolveFromRoot(relPath))
}

export async function dynamicImportFromRoot<T = Record<string, unknown>>(
  relPath: string,
): Promise<T | null> {
  const abs = resolveFromRoot(relPath)
  if (!fs.existsSync(abs)) return null
  const mod = await import(pathToFileURL(abs).href)
  return mod as T
}

export function assertMDeliverableExists(relPath: string, label: string): string {
  const abs = resolveFromRoot(relPath)
  if (!fs.existsSync(abs)) {
    throw new Error(`Missing ${label}: ${relPath} (expected at ${abs})`)
  }
  return abs
}

// ---------------------------------------------------------------------------
// Opaque-box entity builders
// ---------------------------------------------------------------------------

export interface UserOverrides {
  uid?: string
  profile?: Partial<UserProfile>
  billing?: Partial<BillingInfo>
  couple?: Partial<CoupleInfo>
  settings?: Partial<UserSettings>
}

export function makeUser(overrides: UserOverrides = {}): UserDoc {
  const uid = overrides.uid ?? 'uid-user-1'
  const now = 1764840000000 // deterministic baseline timestamp (2025-12-04T09:20:00Z)
  return {
    uid,
    profile: {
      displayName: 'Wahyu',
      email: `${uid}@example.com`,
      photoURL: null,
      locale: 'id',
      currency: 'IDR',
      createdAt: now - 30 * 86_400_000,
      ...overrides.profile,
    },
    billing: {
      plan: 'free',
      status: 'none',
      proExpiresAt: null,
      lifetimeSeatNumber: null,
      aiQuotaMonthly: 0,
      lastOrderId: null,
      ...overrides.billing,
    },
    couple: {
      coupleId: null,
      partnerUid: null,
      partnerName: null,
      inheritedPro: false,
      inheritedProExpiresAt: null,
      lastUnpairedAt: null,
      pairCountThisYear: 0,
      ...overrides.couple,
    },
    settings: {
      lastUsedPocketId: `pocket-main-${uid.slice(0, 8)}`,
      hideAmounts: false,
      ...overrides.settings,
    },
  }
}

export function makePocket(overrides: Partial<Pocket> = {}): Pocket {
  const ownerUid = overrides.ownerUid ?? 'uid-user-1'
  const visibility = overrides.visibility ?? 'private'
  const partnerUid = overrides.readableUids?.find((u) => u !== ownerUid) ?? null
  const defaultReadable =
    visibility === 'private' || !partnerUid ? [ownerUid] : [ownerUid, partnerUid]
  const defaultWritable =
    visibility === 'shared' && partnerUid ? [ownerUid, partnerUid] : [ownerUid]

  return {
    id: overrides.id ?? `pocket-${Math.random().toString(36).slice(2, 8)}`,
    ownerUid,
    coupleId: overrides.coupleId ?? null,
    name: overrides.name ?? 'Dompet Utama',
    color: overrides.color ?? '#7AAF8E',
    icon: overrides.icon ?? '👛',
    mode: overrides.mode ?? 'wallet',
    visibility,
    initialBalance: overrides.initialBalance ?? 0,
    monthlyBudget: overrides.monthlyBudget ?? null,
    targetAmount: overrides.targetAmount ?? null,
    archived: overrides.archived ?? false,
    readableUids: overrides.readableUids ?? defaultReadable,
    writableUids: overrides.writableUids ?? defaultWritable,
    createdAt: overrides.createdAt ?? 1764840000000,
  }
}

export function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  const date = overrides.date ?? '2026-12-04'
  const monthKey = overrides.monthKey ?? date.slice(0, 7)
  const createdByUid = overrides.createdByUid ?? 'uid-user-1'

  return {
    id: overrides.id ?? `tx-${Math.random().toString(36).slice(2, 8)}`,
    pocketId: overrides.pocketId ?? 'pocket-main-uid-user',
    type: overrides.type ?? 'expense',
    amount: overrides.amount ?? 50_000,
    categoryId: overrides.categoryId ?? 'makan',
    note: overrides.note ?? 'Kopi pagi',
    date,
    monthKey,
    createdByUid,
    createdByName: overrides.createdByName ?? 'Wahyu',
    transferGroupId: overrides.transferGroupId,
    transferDirection: overrides.transferDirection,
    counterpartyLabel: overrides.counterpartyLabel,
    readableUids: overrides.readableUids ?? [createdByUid],
    writableUids: overrides.writableUids ?? [createdByUid],
    createdAt: overrides.createdAt ?? 1764840000000,
  }
}

export function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: overrides.id ?? `cat-${Math.random().toString(36).slice(2, 8)}`,
    ownerUid: overrides.ownerUid ?? 'uid-user-1',
    labelId: overrides.labelId ?? 'Kopi',
    labelEn: overrides.labelEn ?? 'Coffee',
    emoji: overrides.emoji ?? '☕',
    color: overrides.color ?? '#C9973A',
    isCustom: overrides.isCustom ?? true,
    createdAt: overrides.createdAt ?? 1764840000000,
  }
}

// ---------------------------------------------------------------------------
// WIB & Clock Helpers
// ---------------------------------------------------------------------------

/**
 * Formats an instant into YYYY-MM-DD in Asia/Jakarta (UTC+7) regardless of host TZ.
 */
export function formatWibDateStr(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/**
 * Creates a Date whose local getters reflect Asia/Jakarta wall-clock when running under TZ=Asia/Jakarta,
 * or shifts an instant by +7h when constructing a UTC-aligned mirror for timezone-agnostic tests.
 */
export async function withTimezone<T>(tz: string, fn: () => T | Promise<T>): Promise<T> {
  const prev = process.env.TZ
  process.env.TZ = tz
  try {
    return await fn()
  } finally {
    if (prev === undefined) {
      delete process.env.TZ
    } else {
      process.env.TZ = prev
    }
  }
}

export async function withFixedNow<T>(nowMs: number, fn: () => T | Promise<T>): Promise<T> {
  const RealDate = globalThis.Date
  class MockDate extends RealDate {
    constructor(value?: number | string | Date, ...rest: number[]) {
      if (value === undefined) {
        super(nowMs)
      } else if (rest.length > 0) {
        super(value as number, rest[0], rest[1] ?? 1, rest[2] ?? 0, rest[3] ?? 0, rest[4] ?? 0, rest[5] ?? 0)
      } else {
        super(value as number | string)
      }
    }
    static now(): number {
      return nowMs
    }
  }
  globalThis.Date = MockDate as DateConstructor
  try {
    return await fn()
  } finally {
    globalThis.Date = RealDate
  }
}

// ---------------------------------------------------------------------------
// Minimal Browser Globals for Node React SSR
// ---------------------------------------------------------------------------

export function ensureBrowserGlobalsForSsr(): void {
  const g = globalThis as Record<string, unknown>
  if (!g.localStorage) {
    const store = new Map<string, string>()
    g.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v))
      },
      removeItem: (k: string) => {
        store.delete(k)
      },
      clear: () => {
        store.clear()
      },
    }
  }
  if (!g.window) {
    g.window = {
      localStorage: g.localStorage,
      matchMedia: () => ({
        matches: false,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }),
      location: { origin: 'https://expense-saas-kita.web.app', href: 'https://expense-saas-kita.web.app/' },
    }
  }
}

// ---------------------------------------------------------------------------
// Genuine In-Memory Firebase Admin (Firestore + Auth) Mock for M1 Handler Tests
// ---------------------------------------------------------------------------

function cloneDoc<T>(val: T): T {
  return val === undefined ? val : structuredClone(val)
}

function getNestedField(obj: Record<string, unknown>, fieldPath: string): unknown {
  const parts = fieldPath.split('.')
  let cur: unknown = obj
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[part]
  }
  return cur
}

function setNestedField(obj: Record<string, unknown>, fieldPath: string, val: unknown): void {
  const parts = fieldPath.split('.')
  let cur: Record<string, unknown> = obj
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i]
    if (cur[k] == null || typeof cur[k] !== 'object') {
      cur[k] = {}
    }
    cur = cur[k] as Record<string, unknown>
  }
  cur[parts[parts.length - 1]] = val
}

const INCREMENT_SYM = Symbol('FieldValue.increment')
const SERVER_TS_SYM = Symbol('FieldValue.serverTimestamp')
const DELETE_FIELD_SYM = Symbol('FieldValue.delete')
const ARRAY_UNION_SYM = Symbol('FieldValue.arrayUnion')
const ARRAY_REMOVE_SYM = Symbol('FieldValue.arrayRemove')

export const MockFieldValue = {
  increment: (n: number) => ({ [INCREMENT_SYM]: n }),
  serverTimestamp: () => ({ [SERVER_TS_SYM]: true }),
  delete: () => ({ [DELETE_FIELD_SYM]: true }),
  arrayUnion: (...elements: unknown[]) => ({ [ARRAY_UNION_SYM]: elements }),
  arrayRemove: (...elements: unknown[]) => ({ [ARRAY_REMOVE_SYM]: elements }),
}

function applyFieldTransform(target: Record<string, unknown>, patch: Record<string, unknown>, isUpdate: boolean): Record<string, unknown> {
  const base = isUpdate ? cloneDoc(target) : {}
  const entries = Object.entries(patch)
  for (const [k, v] of entries) {
    const existing = k.includes('.') ? getNestedField(base, k) : base[k]
    const resolved = resolveSentinel(existing, v)
    if (resolved === DELETE_FIELD_SYM) {
      if (!k.includes('.')) delete base[k]
      continue
    }
    if (k.includes('.')) {
      setNestedField(base, k, resolved)
    } else if (
      resolved &&
      typeof resolved === 'object' &&
      !Array.isArray(resolved) &&
      !(resolved instanceof Date) &&
      !isUpdate
    ) {
      base[k] = applyFieldTransform({}, resolved as Record<string, unknown>, false)
    } else {
      base[k] = resolved
    }
  }
  return base
}

function resolveSentinel(existing: unknown, val: unknown): unknown {
  if (val && typeof val === 'object') {
    const rec = val as Record<symbol, unknown>
    if (INCREMENT_SYM in rec) {
      const prev = typeof existing === 'number' ? existing : 0
      return prev + (rec[INCREMENT_SYM] as number)
    }
    if (SERVER_TS_SYM in rec) {
      return Date.now()
    }
    if (DELETE_FIELD_SYM in rec) {
      return DELETE_FIELD_SYM
    }
    if (ARRAY_UNION_SYM in rec) {
      const arr = Array.isArray(existing) ? [...existing] : []
      for (const el of rec[ARRAY_UNION_SYM] as unknown[]) {
        if (!arr.includes(el)) arr.push(el)
      }
      return arr
    }
    if (ARRAY_REMOVE_SYM in rec) {
      const rem = rec[ARRAY_REMOVE_SYM] as unknown[]
      const arr = Array.isArray(existing) ? existing : []
      return arr.filter((el) => !rem.includes(el))
    }
    if (!Array.isArray(val) && !(val instanceof Date)) {
      const out: Record<string, unknown> = {}
      const existingObj = existing && typeof existing === 'object' ? (existing as Record<string, unknown>) : {}
      for (const [ck, cv] of Object.entries(val)) {
        const nextVal = resolveSentinel(existingObj[ck], cv)
        if (nextVal !== DELETE_FIELD_SYM) out[ck] = nextVal
      }
      return out
    }
  }
  return cloneDoc(val)
}

export interface InMemoryAdminEnv {
  store: Map<string, Record<string, unknown>>
  tokens: Map<string, { uid: string; email?: string; name?: string }>
  db: {
    collection: (name: string) => MockCollectionRef
    doc: (fullPath: string) => MockDocRef
    runTransaction: <T>(fn: (tx: MockTransaction) => Promise<T>) => Promise<T>
    batch: () => MockWriteBatch
  }
  auth: {
    verifyIdToken: (token: string) => Promise<{ uid: string; email?: string; name?: string }>
    getUser: (uid: string) => Promise<{ uid: string; email?: string; displayName?: string }>
  }
  seedDoc: (fullPath: string, data: Record<string, unknown>) => void
  getDocData: (fullPath: string) => Record<string, unknown> | undefined
  listCollection: (colPath: string) => Array<{ id: string; data: Record<string, unknown> }>
}

interface MockDocRef {
  id: string
  path: string
  get: () => Promise<{ exists: boolean; id: string; ref: MockDocRef; data: () => Record<string, unknown> | undefined }>
  set: (data: Record<string, unknown>, opts?: { merge?: boolean }) => Promise<void>
  update: (data: Record<string, unknown>) => Promise<void>
  delete: () => Promise<void>
}

interface MockQuery {
  where: (field: string, op: string, value: unknown) => MockQuery
  orderBy: (field: string, dir?: 'asc' | 'desc') => MockQuery
  limit: (n: number) => MockQuery
  get: () => Promise<{
    empty: boolean
    size: number
    docs: Array<{ id: string; exists: boolean; ref: MockDocRef; data: () => Record<string, unknown> }>
  }>
}

interface MockCollectionRef extends MockQuery {
  id: string
  path: string
  doc: (id?: string) => MockDocRef
  add: (data: Record<string, unknown>) => Promise<MockDocRef>
}

interface MockTransaction {
  get: (ref: MockDocRef | MockQuery) => Promise<unknown>
  set: (ref: MockDocRef, data: Record<string, unknown>, opts?: { merge?: boolean }) => MockTransaction
  update: (ref: MockDocRef, data: Record<string, unknown>) => MockTransaction
  delete: (ref: MockDocRef) => MockTransaction
}

interface MockWriteBatch {
  set: (ref: MockDocRef, data: Record<string, unknown>, opts?: { merge?: boolean }) => MockWriteBatch
  update: (ref: MockDocRef, data: Record<string, unknown>) => MockWriteBatch
  delete: (ref: MockDocRef) => MockWriteBatch
  commit: () => Promise<void>
}

export function createInMemoryAdminEnv(): InMemoryAdminEnv {
  const store = new Map<string, Record<string, unknown>>()
  const tokens = new Map<string, { uid: string; email?: string; name?: string }>()

  function makeDocRef(fullPath: string): MockDocRef {
    const clean = fullPath.replace(/^\/+|\/+$/g, '')
    const parts = clean.split('/')
    const id = parts[parts.length - 1]
    const ref: MockDocRef = {
      id,
      path: clean,
      async get() {
        const d = store.get(clean)
        return {
          exists: d !== undefined,
          id,
          ref,
          data: () => (d ? cloneDoc(d) : undefined),
        }
      },
      async set(data, opts) {
        if (opts?.merge && store.has(clean)) {
          const prev = store.get(clean)!
          store.set(clean, { ...prev, ...applyFieldTransform(prev, data, true) })
        } else {
          store.set(clean, applyFieldTransform({}, data, false))
        }
      },
      async update(data) {
        if (!store.has(clean)) throw new Error(`Document not found: ${clean}`)
        const prev = store.get(clean)!
        store.set(clean, applyFieldTransform(prev, data, true))
      },
      async delete() {
        store.delete(clean)
      },
    }
    return ref
  }

  function makeQuery(
    colPath: string,
    filters: Array<{ field: string; op: string; value: unknown }> = [],
    orders: Array<{ field: string; dir: 'asc' | 'desc' }> = [],
    limitCount?: number,
  ): MockQuery {
    return {
      where(field, op, value) {
        return makeQuery(colPath, [...filters, { field, op, value }], orders, limitCount)
      },
      orderBy(field, dir = 'asc') {
        return makeQuery(colPath, filters, [...orders, { field, dir }], limitCount)
      },
      limit(n) {
        return makeQuery(colPath, filters, orders, n)
      },
      async get() {
        const prefix = `${colPath}/`
        let entries: Array<{ id: string; ref: MockDocRef; dataObj: Record<string, unknown> }> = []
        for (const [k, v] of store.entries()) {
          if (!k.startsWith(prefix)) continue
          const rest = k.slice(prefix.length)
          if (rest.includes('/')) continue
          entries.push({ id: rest, ref: makeDocRef(k), dataObj: cloneDoc(v) })
        }

        for (const f of filters) {
          entries = entries.filter(({ dataObj }) => {
            const actual = getNestedField(dataObj, f.field)
            switch (f.op) {
              case '==':
                return actual === f.value
              case '!=':
                return actual !== f.value
              case 'array-contains':
                return Array.isArray(actual) && actual.includes(f.value)
              case 'in':
                return Array.isArray(f.value) && f.value.includes(actual)
              case '>':
                return typeof actual === 'number' && typeof f.value === 'number' && actual > f.value
              case '>=':
                return typeof actual === 'number' && typeof f.value === 'number' && actual >= f.value
              case '<':
                return typeof actual === 'number' && typeof f.value === 'number' && actual < f.value
              case '<=':
                return typeof actual === 'number' && typeof f.value === 'number' && actual <= f.value
              default:
                return false
            }
          })
        }

        for (const o of orders) {
          entries.sort((a, b) => {
            const av = getNestedField(a.dataObj, o.field) as string | number
            const bv = getNestedField(b.dataObj, o.field) as string | number
            if (av === bv) return 0
            const cmp = av < bv ? -1 : 1
            return o.dir === 'desc' ? -cmp : cmp
          })
        }

        if (limitCount !== undefined) {
          entries = entries.slice(0, limitCount)
        }

        const docs = entries.map((e) => ({
          id: e.id,
          exists: true,
          ref: e.ref,
          data: () => e.dataObj,
        }))
        return { empty: docs.length === 0, size: docs.length, docs }
      },
    }
  }

  function makeCollectionRef(colPath: string): MockCollectionRef {
    const clean = colPath.replace(/^\/+|\/+$/g, '')
    const parts = clean.split('/')
    const q = makeQuery(clean)
    return {
      ...q,
      id: parts[parts.length - 1],
      path: clean,
      doc(id?: string) {
        const docId = id ?? `auto-${Math.random().toString(36).slice(2, 10)}`
        return makeDocRef(`${clean}/${docId}`)
      },
      async add(data: Record<string, unknown>) {
        const ref = this.doc()
        await ref.set(data)
        return ref
      },
    }
  }

  const db = {
    collection: (name: string) => makeCollectionRef(name),
    doc: (fullPath: string) => makeDocRef(fullPath),
    async runTransaction<T>(fn: (tx: MockTransaction) => Promise<T>): Promise<T> {
      const ops: Array<() => Promise<void>> = []
      const tx: MockTransaction = {
        get(refOrQuery) {
          return refOrQuery.get()
        },
        set(ref, data, opts) {
          ops.push(() => ref.set(data, opts))
          return tx
        },
        update(ref, data) {
          ops.push(() => ref.update(data))
          return tx
        },
        delete(ref) {
          ops.push(() => ref.delete())
          return tx
        },
      }
      const res = await fn(tx)
      for (const op of ops) {
        await op()
      }
      return res
    },
    batch(): MockWriteBatch {
      const ops: Array<() => Promise<void>> = []
      const batch: MockWriteBatch = {
        set(ref, data, opts) {
          ops.push(() => ref.set(data, opts))
          return batch
        },
        update(ref, data) {
          ops.push(() => ref.update(data))
          return batch
        },
        delete(ref) {
          ops.push(() => ref.delete())
          return batch
        },
        async commit() {
          for (const op of ops) {
            await op()
          }
        },
      }
      return batch
    },
  }

  const auth = {
    async verifyIdToken(token: string) {
      const entry = tokens.get(token)
      if (!entry) {
        const err = new Error('Invalid or expired Firebase ID token') as Error & { code?: string }
        err.code = 'auth/argument-error'
        throw err
      }
      return entry
    },
    async getUser(uid: string) {
      const userDoc = store.get(`users/${uid}`)
      const profile = (userDoc?.profile as Record<string, unknown> | undefined) ?? {}
      return {
        uid,
        email: (profile.email as string | undefined) ?? `${uid}@example.com`,
        displayName: (profile.displayName as string | undefined) ?? uid,
      }
    },
  }

  return {
    store,
    tokens,
    db,
    auth,
    seedDoc(fullPath: string, data: Record<string, unknown>) {
      store.set(fullPath.replace(/^\/+|\/+$/g, ''), cloneDoc(data))
    },
    getDocData(fullPath: string) {
      const v = store.get(fullPath.replace(/^\/+|\/+$/g, ''))
      return v ? cloneDoc(v) : undefined
    },
    listCollection(colPath: string) {
      const prefix = `${colPath.replace(/^\/+|\/+$/g, '')}/`
      const out: Array<{ id: string; data: Record<string, unknown> }> = []
      for (const [k, v] of store.entries()) {
        if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
          out.push({ id: k.slice(prefix.length), data: cloneDoc(v) })
        }
      }
      return out
    },
  }
}

export interface MockHttpReq {
  method: string
  headers: Record<string, string | undefined>
  body?: unknown
  query?: Record<string, string>
}

export interface MockHttpRes {
  statusCode: number
  headers: Record<string, string>
  body: unknown
  status: (code: number) => MockHttpRes
  setHeader: (k: string, v: string) => MockHttpRes
  json: (payload: unknown) => MockHttpRes
  send: (payload: unknown) => MockHttpRes
  end: () => MockHttpRes
}

export function createMockHttpReqRes(init: Partial<MockHttpReq> = {}): {
  req: MockHttpReq
  res: MockHttpRes
} {
  const req: MockHttpReq = {
    method: init.method ?? 'GET',
    headers: init.headers ?? {},
    body: init.body,
    query: init.query ?? {},
  }
  const res: MockHttpRes = {
    statusCode: 200,
    headers: {},
    body: undefined,
    status(code: number) {
      res.statusCode = code
      return res
    },
    setHeader(k: string, v: string) {
      res.headers[k.toLowerCase()] = v
      return res
    },
    json(payload: unknown) {
      res.body = payload
      return res
    },
    send(payload: unknown) {
      res.body = payload
      return res
    },
    end() {
      return res
    },
  }
  return { req, res }
}
