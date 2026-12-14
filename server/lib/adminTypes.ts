import type { Auth } from 'firebase-admin/auth'
import type { Firestore } from 'firebase-admin/firestore'

export interface DocSnapshotLike {
  readonly exists: boolean
  readonly id: string
  readonly ref: DocRefLike
  data(): Record<string, unknown> | undefined
}

export interface QueryDocSnapshotLike {
  readonly exists: boolean
  readonly id: string
  readonly ref: DocRefLike
  data(): Record<string, unknown>
}

export interface QuerySnapshotLike {
  readonly empty: boolean
  readonly size: number
  readonly docs: QueryDocSnapshotLike[]
}

export interface DocRefLike {
  readonly id: string
  readonly path: string
  get(): Promise<DocSnapshotLike>
  set(data: Record<string, unknown>, opts?: { merge?: boolean }): Promise<unknown>
  update(data: Record<string, unknown>): Promise<unknown>
  delete(): Promise<unknown>
}

export interface QueryLike {
  where(field: string, op: string, value: unknown): QueryLike
  orderBy(field: string, dir?: 'asc' | 'desc'): QueryLike
  limit(n: number): QueryLike
  get(): Promise<QuerySnapshotLike>
}

export interface CollectionRefLike extends QueryLike {
  readonly id: string
  readonly path: string
  doc(id?: string): DocRefLike
  add(data: Record<string, unknown>): Promise<DocRefLike>
}

export interface TransactionLike {
  get(refOrQuery: DocRefLike): Promise<unknown>
  set(ref: DocRefLike, data: Record<string, unknown>, opts?: { merge?: boolean }): TransactionLike
  update(ref: DocRefLike, data: Record<string, unknown>): TransactionLike
  delete(ref: DocRefLike): TransactionLike
}

export interface WriteBatchLike {
  set(ref: DocRefLike, data: Record<string, unknown>, opts?: { merge?: boolean }): WriteBatchLike
  update(ref: DocRefLike, data: Record<string, unknown>): WriteBatchLike
  delete(ref: DocRefLike): WriteBatchLike
  commit(): Promise<unknown>
}

export interface AdminDbLike {
  collection(name: string): CollectionRefLike
  doc(fullPath: string): DocRefLike
  runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T>
  batch(): WriteBatchLike
}

export interface AdminAuthLike {
  verifyIdToken(token: string): Promise<{ uid: string; email?: string; name?: string }>
  getUser?(uid: string): Promise<{ uid: string; email?: string; displayName?: string }>
  getUserByEmail?(email: string): Promise<{ uid: string; email?: string; displayName?: string }>
}

export interface HandlerDeps {
  db?: AdminDbLike | Firestore
  auth?: AdminAuthLike | Auth
  now?: () => number
  webhookSecret?: string
}

export function asAdminDb(db?: AdminDbLike | Firestore): AdminDbLike | undefined {
  return db as AdminDbLike | undefined
}

export function asDocSnapshot(snap: unknown): DocSnapshotLike {
  return snap as DocSnapshotLike
}
