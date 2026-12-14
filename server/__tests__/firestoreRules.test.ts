import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const RULES_PATH = path.resolve(__dirname, '../../firestore.rules')
const rules = fs.readFileSync(RULES_PATH, 'utf8')

describe('Firestore Security Rules (Structural Invariants)', () => {
  it('enforces M1 rule updates: public launchConfig get, category isCustom/coupleId, onboarding settings, non-owner archived, and unique UID lists', () => {
    expect(rules).toContain('allow get: if true;')
    expect(rules).toContain('allow list, write: if false;')
    expect(rules).toContain(
      "settings.keys().hasOnly(['lastUsedPocketId', 'hideAmounts', 'hasSeenOnboarding', 'onboardingCompletedAt'])",
    )
    expect(rules).toContain("listVal[0] != listVal[1]")
    expect(rules).toContain("'isCustom' in data && data.isCustom is bool && data.isCustom == true")
    expect(rules).toContain("areImmutableFieldsUnchanged(['id', 'ownerUid', 'createdAt', 'isCustom'])")
    expect(rules).toContain("'isCustom' in resource.data && resource.data.isCustom == true")
    expect(rules).toContain(
      "areImmutableFieldsUnchanged(['readableUids', 'writableUids', 'visibility', 'coupleId', 'archived'])",
    )
    expect(rules).toContain("uid() in resource.data.memberUids")
    expect(rules).toContain("hasOnlyAllowedFields(['uid', 'profile', 'settings', 'billing', 'couple'])")
  })
})

const describeEmulator = describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)

describeEmulator('Firestore Security Rules (Emulator Suite)', () => {
  let testEnv: RulesTestEnvironment

  const makeValidUser = (uid: string) => ({
    uid,
    profile: {
      displayName: uid,
      email: `${uid}@example.com`,
      photoURL: null,
      locale: 'id',
      currency: 'IDR',
      createdAt: 1_765_000_000_000,
    },
    settings: {
      lastUsedPocketId: `pocket-main-${uid.slice(0, 8)}`,
      hideAmounts: false,
    },
  })

  const makeValidPocket = (ownerUid: string, overrides: Record<string, unknown> = {}) => ({
    ownerUid,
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
    readableUids: [ownerUid],
    writableUids: [ownerUid],
    createdAt: 1_765_000_000_000,
    ...overrides,
  })

  const makeValidCategory = (ownerUid: string, overrides: Record<string, unknown> = {}) => ({
    id: 'cat-1',
    ownerUid,
    coupleId: null,
    label: 'Kopi',
    labelId: 'Kopi',
    labelEn: 'Coffee',
    emoji: '☕',
    color: '#C9973A',
    isCustom: true,
    readableUids: [ownerUid],
    createdAt: 1_765_000_000_000,
    ...overrides,
  })

  beforeAll(async () => {
    const rawHost = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').trim()
    let host = '127.0.0.1'
    let port = 8080
    if (rawHost.startsWith('[')) {
      const closeIdx = rawHost.indexOf(']')
      if (closeIdx !== -1) {
        host = rawHost.slice(1, closeIdx) || '127.0.0.1'
        const rest = rawHost.slice(closeIdx + 1)
        port = rest.startsWith(':') ? Number(rest.slice(1)) || 8080 : 8080
      }
    } else {
      const colonIdx = rawHost.lastIndexOf(':')
      if (colonIdx > 0) {
        host = rawHost.slice(0, colonIdx) || '127.0.0.1'
        port = Number(rawHost.slice(colonIdx + 1)) || 8080
      } else if (rawHost) {
        host = rawHost
      }
    }
    testEnv = await initializeTestEnvironment({
      projectId: 'expense-saas-kita-m1-rules',
      firestore: {
        rules,
        host,
        port,
      },
    })
  })

  beforeEach(async () => {
    await testEnv.clearFirestore()
  })

  afterAll(async () => {
    if (testEnv) await testEnv.cleanup()
  })

  it('system/launchConfig allows unauthenticated get, denies list and all writes', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc('system/launchConfig').set({ lifetimeSeatsClaimed: 12 })
    })

    const unauthDb = testEnv.unauthenticatedContext().firestore()
    const authDb = testEnv.authenticatedContext('uidA').firestore()

    await assertSucceeds(unauthDb.doc('system/launchConfig').get())
    await assertFails(unauthDb.collection('system').get())
    await assertFails(unauthDb.doc('system/launchConfig').set({ lifetimeSeatsClaimed: 0 }))
    await assertFails(authDb.doc('system/launchConfig').set({ lifetimeSeatsClaimed: 0 }))
  })

  it('users/{uid} supports bootstrap create, dot-notation settings updates including onboarding, and freezes billing/couple/uid', async () => {
    const dbA = testEnv.authenticatedContext('uidA').firestore()

    await assertSucceeds(dbA.doc('users/uidA').set(makeValidUser('uidA')))
    await assertSucceeds(
      dbA.doc('users/uidA').update({
        'settings.hideAmounts': true,
        'settings.hasSeenOnboarding': true,
        'settings.onboardingCompletedAt': 1_765_000_100_000,
      }),
    )
    await assertFails(dbA.doc('users/uidA').update({ 'billing.plan': 'pro_lifetime' }))
    await assertFails(dbA.doc('users/uidA').update({ 'couple.inheritedPro': true }))
    await assertFails(dbA.doc('users/uidA').update({ extraTopLevelField: 'bad' }))
  })

  it('couples/{coupleId} allows memberUids read only and denies writes; coupleInvites denies all', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await db.doc('couples/c1').set({ memberUids: ['uidA', 'uidB'], status: 'active' })
      await db.doc('coupleInvites/ABCD23').set({ code: 'ABCD23', creatorUid: 'uidA' })
    })

    const dbA = testEnv.authenticatedContext('uidA').firestore()
    const dbC = testEnv.authenticatedContext('uidC').firestore()

    await assertSucceeds(dbA.doc('couples/c1').get())
    await assertFails(dbC.doc('couples/c1').get())
    await assertFails(dbA.doc('couples/c1').update({ status: 'archived' }))
    await assertFails(dbA.doc('coupleInvites/ABCD23').get())
    await assertFails(dbA.doc('coupleInvites/ZZZZZZ').set({ code: 'ZZZZZZ' }))
  })

  it('categories enforces isCustom == true, coupleId/readableUids alignment, and immutable isCustom', async () => {
    const dbA = testEnv.authenticatedContext('uidA').firestore()
    const dbB = testEnv.authenticatedContext('uidB').firestore()

    // Valid private custom category
    await assertSucceeds(dbA.doc('categories/cat-1').set(makeValidCategory('uidA')))
    // Partner cannot read private category
    await assertFails(dbB.doc('categories/cat-1').get())

    // Non-custom category denied
    await assertFails(
      dbA.doc('categories/cat-bad-custom').set(makeValidCategory('uidA', { isCustom: false })),
    )
    // coupleId == null with 2 UIDs denied
    await assertFails(
      dbA
        .doc('categories/cat-bad-uids')
        .set(makeValidCategory('uidA', { coupleId: null, readableUids: ['uidA', 'uidB'] })),
    )
    // Duplicate UIDs in readableUids denied
    await assertFails(
      dbA
        .doc('categories/cat-dup')
        .set(makeValidCategory('uidA', { coupleId: 'c1', readableUids: ['uidA', 'uidA'] })),
    )
    // Shared category with coupleId succeeds for owner, readable by partner, non-deletable by partner
    await assertSucceeds(
      dbA
        .doc('categories/cat-shared')
        .set(makeValidCategory('uidA', { id: 'cat-shared', coupleId: 'c1', readableUids: ['uidA', 'uidB'] })),
    )
    await assertSucceeds(dbB.doc('categories/cat-shared').get())
    await assertFails(dbB.doc('categories/cat-shared').delete())
    await assertFails(dbA.doc('categories/cat-shared').update({ isCustom: false }))
    await assertSucceeds(dbA.doc('categories/cat-shared').delete())
  })

  it('pockets prevents non-owner from mutating archived, visibility, coupleId, or ACL lists', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc('pockets/p-shared').set(
        makeValidPocket('uidA', {
          coupleId: 'c1',
          visibility: 'shared',
          readableUids: ['uidA', 'uidB'],
          writableUids: ['uidA', 'uidB'],
        }),
      )
    })

    const dbA = testEnv.authenticatedContext('uidA').firestore()
    const dbB = testEnv.authenticatedContext('uidB').firestore()

    await assertSucceeds(dbB.doc('pockets/p-shared').update({ name: 'Renamed by Partner' }))
    await assertFails(dbB.doc('pockets/p-shared').update({ archived: true }))
    await assertFails(dbB.doc('pockets/p-shared').update({ visibility: 'private' }))
    await assertSucceeds(dbA.doc('pockets/p-shared').update({ archived: true }))
  })
})
