import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth'
import { doc, getDoc, writeBatch } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import type { Pocket } from '../types/models'

function requireFirebase() {
  if (!auth || !db) {
    throw new Error('Firebase is not configured. Copy .env.example to .env and add your project keys.')
  }
  return { auth, db }
}

const bootstrapInFlight = new Map<string, Promise<void>>()

/**
 * Ensures first-time users get their user profile document and mandatory
 * default "Dompet Utama" pocket (eliminating orphan transactions).
 * Server-only fields (billing, couple) are omitted on create per firestore.rules.
 * Deduplicated per uid so concurrent registerWithEmail + onAuthStateChanged calls
 * share a single atomic bootstrap batch.
 */
export function ensureUserBootstrap(fbUser: User): Promise<void> {
  const existing = bootstrapInFlight.get(fbUser.uid)
  if (existing) return existing

  const task = (async () => {
    const { db: firestore } = requireFirebase()
    const userRef = doc(firestore, 'users', fbUser.uid)
    const snap = await getDoc(userRef)
    if (snap.exists()) return

    const defaultPocketId = `pocket-main-${fbUser.uid.slice(0, 8)}`
    const now = Date.now()
    const displayName = fbUser.displayName || fbUser.email?.split('@')[0] || 'Kamu'

    const defaultPocket: Pocket = {
      id: defaultPocketId,
      ownerUid: fbUser.uid,
      coupleId: null,
      name: 'Dompet Utama',
      color: '#7AAF8E',
      icon: '👛',
      mode: 'wallet',
      visibility: 'private',
      initialBalance: 0,
      monthlyBudget: null,
      targetAmount: null,
      archived: false,
      readableUids: [fbUser.uid],
      writableUids: [fbUser.uid],
      createdAt: now,
    }

    const batch = writeBatch(firestore)
    batch.set(userRef, {
      uid: fbUser.uid,
      profile: {
        displayName,
        email: fbUser.email || '',
        photoURL: fbUser.photoURL || null,
        locale: 'id',
        currency: 'IDR',
        createdAt: now,
      },
      settings: {
        lastUsedPocketId: defaultPocketId,
        hideAmounts: false,
      },
    })
    batch.set(doc(firestore, 'pockets', defaultPocketId), defaultPocket)
    await batch.commit()
  })().finally(() => {
    bootstrapInFlight.delete(fbUser.uid)
  })

  bootstrapInFlight.set(fbUser.uid, task)
  return task
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  const { auth: fbAuth } = requireFirebase()
  const cred = await signInWithEmailAndPassword(fbAuth, email, password)
  await ensureUserBootstrap(cred.user)
  return cred.user
}

export async function registerWithEmail(email: string, password: string): Promise<User> {
  const { auth: fbAuth } = requireFirebase()
  const cred = await createUserWithEmailAndPassword(fbAuth, email, password)
  await ensureUserBootstrap(cred.user)
  return cred.user
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { auth: fbAuth } = requireFirebase()
  await sendPasswordResetEmail(fbAuth, email)
}

export async function logout(): Promise<void> {
  const { auth: fbAuth } = requireFirebase()
  await signOut(fbAuth)
}
