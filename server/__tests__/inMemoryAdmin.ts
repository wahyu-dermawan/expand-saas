import type {
  AdminAuthLike,
  AdminDbLike,
  CollectionRefLike,
  DocRefLike,
  DocSnapshotLike,
  QueryDocSnapshotLike,
  QueryLike,
  TransactionLike,
  WriteBatchLike,
} from '../lib/adminTypes.js'
import type { ApiRequest, ApiResponse } from '../lib/http.js'

function clone<T>(val: T): T {
  return val === undefined ? val : structuredClone(val)
}

function getNested(obj: Record<string, unknown>, path: string): unknown {
  let cur: unknown = obj
  for (const part of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[part]
  }
  return cur
}

function setNested(obj: Record<string, unknown>, path: string, val: unknown): void {
  const parts = path.split('.')
  let cur: Record<string, unknown> = obj
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]!
    if (cur[key] == null || typeof cur[key] !== 'object' || Array.isArray(cur[key])) {
      cur[key] = {}
    }
    cur = cur[key] as Record<string, unknown>
  }
  cur[parts[parts.length - 1]!] = clone(val)
}

function applyPatch(
  prev: Record<string, unknown>,
  patch: Record<string, unknown>,
  isUpdate: boolean,
): Record<string, unknown> {
  const next = isUpdate ? clone(prev) : {}
  for (const [k, v] of Object.entries(patch)) {
    if (k.includes('.')) {
      setNested(next, k, v)
    } else {
      next[k] = clone(v)
    }
  }
  return next
}

export interface InMemoryAdmin {
  store: Map<string, Record<string, unknown>>
  tokens: Map<string, { uid: string; email?: string; name?: string }>
  emails: Map<string, { uid: string; email: string; displayName?: string }>
  batchCommitCount: number
  db: AdminDbLike
  auth: AdminAuthLike
  seed(path: string, data: Record<string, unknown>): void
  getData(path: string): Record<string, unknown> | undefined
}

export function createInMemoryAdmin(): InMemoryAdmin {
  const store = new Map<string, Record<string, unknown>>()
  const tokens = new Map<string, { uid: string; email?: string; name?: string }>()
  const emails = new Map<string, { uid: string; email: string; displayName?: string }>()
  let autoIdSeq = 1
  const state = { batchCommitCount: 0 }

  function makeDocRef(fullPath: string): DocRefLike {
    const clean = fullPath.replace(/^\/+|\/+$/g, '')
    const parts = clean.split('/')
    const id = parts[parts.length - 1]!
    const ref: DocRefLike = {
      id,
      path: clean,
      async get(): Promise<DocSnapshotLike> {
        const d = store.get(clean)
        return {
          exists: d !== undefined,
          id,
          ref,
          data: () => (d ? clone(d) : undefined),
        }
      },
      async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
        if (opts?.merge && store.has(clean)) {
          const prev = store.get(clean)!
          store.set(clean, { ...prev, ...applyPatch(prev, data, true) })
        } else {
          store.set(clean, applyPatch({}, data, false))
        }
      },
      async update(data: Record<string, unknown>) {
        if (!store.has(clean)) {
          throw new Error(`Document does not exist: ${clean}`)
        }
        const prev = store.get(clean)!
        store.set(clean, applyPatch(prev, data, true))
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
    limitNum?: number,
  ): QueryLike {
    return {
      where(field: string, op: string, value: unknown) {
        return makeQuery(colPath, [...filters, { field, op, value }], orders, limitNum)
      },
      orderBy(field: string, dir: 'asc' | 'desc' = 'asc') {
        return makeQuery(colPath, filters, [...orders, { field, dir }], limitNum)
      },
      limit(n: number) {
        return makeQuery(colPath, filters, orders, n)
      },
      async get() {
        const prefix = `${colPath}/`
        let rows: Array<{ id: string; ref: DocRefLike; dataObj: Record<string, unknown> }> = []
        for (const [k, v] of store.entries()) {
          if (!k.startsWith(prefix)) continue
          const rest = k.slice(prefix.length)
          if (rest.includes('/')) continue
          rows.push({ id: rest, ref: makeDocRef(k), dataObj: clone(v) })
        }

        for (const f of filters) {
          rows = rows.filter(({ dataObj }) => {
            const actual = getNested(dataObj, f.field)
            switch (f.op) {
              case '==':
                return actual === f.value
              case '!=':
                return actual !== f.value
              case 'array-contains':
                return Array.isArray(actual) && actual.includes(f.value)
              case 'in':
                return Array.isArray(f.value) && f.value.includes(actual)
              default:
                return false
            }
          })
        }

        for (const o of orders) {
          rows.sort((a, b) => {
            const av = getNested(a.dataObj, o.field) as string | number
            const bv = getNested(b.dataObj, o.field) as string | number
            if (av === bv) return 0
            const cmp = av < bv ? -1 : 1
            return o.dir === 'desc' ? -cmp : cmp
          })
        }

        if (limitNum !== undefined) {
          rows = rows.slice(0, limitNum)
        }

        const docs: QueryDocSnapshotLike[] = rows.map((r) => ({
          id: r.id,
          exists: true,
          ref: r.ref,
          data: () => r.dataObj,
        }))
        return { empty: docs.length === 0, size: docs.length, docs }
      },
    }
  }

  function makeCollection(colPath: string): CollectionRefLike {
    const clean = colPath.replace(/^\/+|\/+$/g, '')
    const parts = clean.split('/')
    const q = makeQuery(clean)
    return {
      ...q,
      id: parts[parts.length - 1]!,
      path: clean,
      doc(id?: string) {
        const docId = id ?? `auto-${autoIdSeq++}`
        return makeDocRef(`${clean}/${docId}`)
      },
      async add(data: Record<string, unknown>) {
        const ref = this.doc()
        await ref.set(data)
        return ref
      },
    }
  }

  const db: AdminDbLike = {
    collection: (name: string) => makeCollection(name),
    doc: (fullPath: string) => makeDocRef(fullPath),
    async runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T> {
      const ops: Array<() => Promise<unknown>> = []
      const tx: TransactionLike = {
        get(refOrQuery: DocRefLike) {
          return refOrQuery.get()
        },
        set(ref: DocRefLike, data: Record<string, unknown>, opts?: { merge?: boolean }) {
          ops.push(() => ref.set(data, opts))
          return tx
        },
        update(ref: DocRefLike, data: Record<string, unknown>) {
          ops.push(() => ref.update(data))
          return tx
        },
        delete(ref: DocRefLike) {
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
    batch(): WriteBatchLike {
      const ops: Array<() => Promise<unknown>> = []
      const batch: WriteBatchLike = {
        set(ref: DocRefLike, data: Record<string, unknown>, opts?: { merge?: boolean }) {
          ops.push(() => ref.set(data, opts))
          return batch
        },
        update(ref: DocRefLike, data: Record<string, unknown>) {
          ops.push(() => ref.update(data))
          return batch
        },
        delete(ref: DocRefLike) {
          ops.push(() => ref.delete())
          return batch
        },
        async commit() {
          state.batchCommitCount++
          for (const op of ops) {
            await op()
          }
        },
      }
      return batch
    },
  }

  const auth: AdminAuthLike = {
    async verifyIdToken(token: string) {
      const entry = tokens.get(token)
      if (!entry) {
        throw new Error('Invalid token')
      }
      return entry
    },
    async getUser(uid: string) {
      const d = store.get(`users/${uid}`)
      const profile = (d?.profile as Record<string, unknown> | undefined) ?? {}
      return {
        uid,
        email: typeof profile.email === 'string' ? profile.email : `${uid}@example.com`,
        displayName: typeof profile.displayName === 'string' ? profile.displayName : uid,
      }
    },
    async getUserByEmail(email: string) {
      const entry = emails.get(email.toLowerCase())
      if (!entry) {
        throw new Error('User not found')
      }
      return entry
    },
  }

  return {
    store,
    tokens,
    emails,
    get batchCommitCount() {
      return state.batchCommitCount
    },
    db,
    auth,
    seed(fullPath: string, data: Record<string, unknown>) {
      store.set(fullPath.replace(/^\/+|\/+$/g, ''), clone(data))
    },
    getData(fullPath: string) {
      const d = store.get(fullPath.replace(/^\/+|\/+$/g, ''))
      return d ? clone(d) : undefined
    },
  }
}

export interface MockRes extends ApiResponse {
  headers: Record<string, string>
  body: unknown
  ended: boolean
}

export function createMockReqRes(init: Partial<ApiRequest> = {}): {
  req: ApiRequest
  res: MockRes
} {
  const req: ApiRequest = {
    method: init.method ?? 'GET',
    url: init.url,
    headers: init.headers ?? {},
    body: init.body,
    rawBody: init.rawBody,
    query: init.query ?? {},
  }
  const res: MockRes = {
    statusCode: 200,
    headers: {},
    body: undefined,
    ended: false,
    setHeader(name: string, value: string | number | readonly string[]) {
      res.headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value)
      return res
    },
    status(code: number) {
      res.statusCode = code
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
      res.ended = true
      return res
    },
  }
  return { req, res }
}

export function makeUserDoc(
  uid: string,
  overrides: {
    displayName?: string
    email?: string
    billing?: Record<string, unknown>
    couple?: Record<string, unknown>
  } = {},
): Record<string, unknown> {
  return {
    uid,
    profile: {
      displayName: overrides.displayName ?? uid,
      email: overrides.email ?? `${uid}@example.com`,
      photoURL: null,
      locale: 'id',
      currency: 'IDR',
      createdAt: 1_760_000_000_000,
    },
    settings: {
      lastUsedPocketId: `pocket-main-${uid.slice(0, 8)}`,
      hideAmounts: false,
    },
    ...(overrides.billing ? { billing: overrides.billing } : {}),
    ...(overrides.couple ? { couple: overrides.couple } : {}),
  }
}
