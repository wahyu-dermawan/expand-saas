import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createRequire } from 'node:module'
import net from 'node:net'
import { readTextFromRoot } from './helpers/testFixtures'

const require = createRequire(import.meta.url)

interface EmulatorCapability {
  hasRulesUnitTesting: boolean
  emulatorReachable: boolean
  host: string
  port: number
  reason: string
}

async function checkTcpPort(host: string, port: number, timeoutMs = 400): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port })
    let settled = false
    const done = (ok: boolean) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

function parseEmulatorHost(rawHost: string): { host: string; port: number } {
  const trimmed = rawHost.trim()
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']')
    if (closeIdx !== -1) {
      const host = trimmed.slice(1, closeIdx)
      const rest = trimmed.slice(closeIdx + 1)
      const port = rest.startsWith(':') ? Number(rest.slice(1)) || 8080 : 8080
      return { host: host || '127.0.0.1', port }
    }
  }
  const colonIdx = trimmed.lastIndexOf(':')
  if (colonIdx > 0) {
    const host = trimmed.slice(0, colonIdx)
    const port = Number(trimmed.slice(colonIdx + 1)) || 8080
    return { host: host || '127.0.0.1', port }
  }
  return { host: trimmed || '127.0.0.1', port: 8080 }
}

async function detectEmulatorCapabilities(): Promise<EmulatorCapability> {
  let hasRulesUnitTesting = false
  try {
    require.resolve('@firebase/rules-unit-testing')
    hasRulesUnitTesting = true
  } catch {
    hasRulesUnitTesting = false
  }

  const rawHost = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'
  const { host, port } = parseEmulatorHost(rawHost)
  const emulatorReachable = hasRulesUnitTesting ? await checkTcpPort(host, port) : false

  let reason = 'ready'
  if (!hasRulesUnitTesting) {
    reason = '@firebase/rules-unit-testing is not installed in node_modules'
  } else if (!emulatorReachable) {
    reason = `Firestore Emulator not reachable at ${host}:${port}`
  }

  return { hasRulesUnitTesting, emulatorReachable, host, port, reason }
}

/**
 * Extracts a brace-balanced block starting from a regex match inside firestore.rules.
 */
function extractRuleBlock(rulesSrc: string, headerPattern: RegExp): string {
  const match = headerPattern.exec(rulesSrc)
  if (!match || match.index === undefined) {
    throw new Error(`Rule block not found for pattern: ${headerPattern}`)
  }
  const startIdx = rulesSrc.indexOf('{', match.index + match[0].length)
  if (startIdx === -1) {
    throw new Error(`Opening brace not found for pattern: ${headerPattern}`)
  }
  let depth = 0
  for (let i = startIdx; i < rulesSrc.length; i++) {
    if (rulesSrc[i] === '{') depth++
    else if (rulesSrc[i] === '}') {
      depth--
      if (depth === 0) return rulesSrc.slice(startIdx, i + 1)
    }
  }
  throw new Error(`Unclosed rule block for pattern: ${headerPattern}`)
}

const rulesSrc = readTextFromRoot('firestore.rules')
const capPromise = detectEmulatorCapabilities()

// ===========================================================================
// Structural / Rule-Parser Invariants (Always Runs — Zero False Passes)
// ===========================================================================
describe('Area 11: Firestore Security Rules — Structural & Rule-Parser Invariants', () => {
  let cap: EmulatorCapability

  beforeAll(async () => {
    cap = await capPromise
    if (cap.hasRulesUnitTesting && cap.emulatorReachable) {
      console.info(`[firestore.rules] Live emulator mode: ENABLED (${cap.host}:${cap.port})`)
    } else {
      console.info(`[firestore.rules] Live emulator mode: SKIPPED (${cap.reason}) — running structural rule-parser assertions`)
    }
  })

  it('T1-SEC-01: users, pockets, and transactions enforce strict tenant isolation on reads', () => {
    const usersBlock = extractRuleBlock(rulesSrc, /match\s+\/users\/\{userId\}/)
    const pocketsBlock = extractRuleBlock(rulesSrc, /match\s+\/pockets\/\{pocketId\}/)
    const txBlock = extractRuleBlock(rulesSrc, /match\s+\/transactions\/\{txId\}/)

    expect(usersBlock).toMatch(/allow\s+read:\s*if\s+isOwner\(userId\)/)
    expect(pocketsBlock).toMatch(/allow\s+read:\s*if\s+isSignedIn\(\)\s*&&\s*uid\(\)\s+in\s+resource\.data\.readableUids/)
    expect(txBlock).toMatch(/allow\s+read:\s*if\s+isSignedIn\(\)\s*&&\s*uid\(\)\s+in\s+resource\.data\.readableUids/)
  })

  it('T1-SEC-02: users/{userId} allows owner create with uid, profile (IDR, id|en), and settings', () => {
    const usersBlock = extractRuleBlock(rulesSrc, /match\s+\/users\/\{userId\}/)
    const userValidator = extractRuleBlock(rulesSrc, /function\s+isValidUserDoc\s*\(data,\s*userId\)/)
    const profileValidator = extractRuleBlock(rulesSrc, /function\s+isValidUserProfile\s*\(profile\)/)

    expect(usersBlock).toMatch(/allow\s+create:\s*if\s+isOwner\(userId\)/)
    expect(usersBlock).toContain("hasOnlyAllowedFields(['uid', 'profile', 'settings'])")
    expect(userValidator).toContain('data.uid == userId')
    expect(profileValidator).toContain("profile.locale in ['id', 'en']")
    expect(profileValidator).toContain("profile.currency == 'IDR'")
  })

  it('T1-SEC-03: users/{userId} forbids billing & couple on create, freezes them on update, and denies delete', () => {
    const usersBlock = extractRuleBlock(rulesSrc, /match\s+\/users\/\{userId\}/)
    expect(usersBlock).toContain("!('billing' in request.resource.data)")
    expect(usersBlock).toContain("!('couple' in request.resource.data)")
    expect(usersBlock).toContain("areImmutableFieldsUnchanged(['billing', 'couple', 'uid'])")
    expect(usersBlock).toMatch(/allow\s+delete:\s*if\s+false/)
  })

  it('T1-SEC-04: pockets enforces writableUids on update, owner-only delete, and writable subset of readable', () => {
    const pocketsBlock = extractRuleBlock(rulesSrc, /match\s+\/pockets\/\{pocketId\}/)
    const pocketValidator = extractRuleBlock(rulesSrc, /function\s+isValidPocket\s*\(data\)/)

    expect(pocketsBlock).toMatch(/allow\s+update:\s*if\s+isSignedIn\(\)[\s\S]*uid\(\)\s+in\s+resource\.data\.writableUids/)
    expect(pocketsBlock).toMatch(/allow\s+delete:\s*if\s+isSignedIn\(\)\s*&&\s*resource\.data\.ownerUid\s*==\s*uid\(\)/)
    expect(pocketValidator).toContain('data.writableUids.hasOnly(data.readableUids)')
  })

  it('T1-SEC-05: couples (member read, no write), coupleInvites (deny all), system/launchConfig (public get, no list/write)', () => {
    const couplesBlock = extractRuleBlock(rulesSrc, /match\s+\/couples\/\{coupleId\}/)
    const invitesBlock = extractRuleBlock(rulesSrc, /match\s+\/coupleInvites\/\{code\}/)
    const launchBlock = extractRuleBlock(rulesSrc, /match\s+\/system\/launchConfig/)

    expect(couplesBlock).toMatch(/allow\s+read:\s*if\s+isSignedIn\(\)[\s\S]*uid\(\)\s+in\s+resource\.data\.memberUids/)
    expect(couplesBlock).toMatch(/allow\s+write:\s*if\s+false/)
    expect(invitesBlock).toMatch(/allow\s+read,\s*write:\s*if\s+false/)
    expect(launchBlock).toMatch(/allow\s+get:\s*if\s+true/)
    expect(launchBlock).toMatch(/allow\s+list,\s*write:\s*if\s+false/)
  })

  it('T1-SEC-06: transactions and categories enforce ownership, ACL membership, and default deny fallback', () => {
    const txBlock = extractRuleBlock(rulesSrc, /match\s+\/transactions\/\{txId\}/)
    const catBlock = extractRuleBlock(rulesSrc, /match\s+\/categories\/\{catId\}/)
    const defaultDeny = extractRuleBlock(rulesSrc, /match\s+\/\{document=\*\*\}/)

    expect(txBlock).toContain('isValidTransaction(request.resource.data)')
    expect(txBlock).toContain('request.resource.data.createdByUid == uid()')
    expect(catBlock).toContain('isValidCategory(request.resource.data)')
    expect(catBlock).toContain('request.resource.data.ownerUid == uid()')
    expect(defaultDeny).toMatch(/allow\s+read,\s*write:\s*if\s+false/)
  })

  it('T2-SEC-01: transactions enforce YYYY-MM-DD, YYYY-MM, and date[0:7] == monthKey', () => {
    const txValidator = extractRuleBlock(rulesSrc, /function\s+isValidTransaction\s*\(data\)/)
    const dateFn = extractRuleBlock(rulesSrc, /function\s+isValidDateString\s*\(dateStr\)/)
    const monthFn = extractRuleBlock(rulesSrc, /function\s+isValidMonthKey\s*\(monthKey\)/)

    expect(txValidator).toContain('data.date[0:7] == data.monthKey')
    expect(dateFn).toContain('dateStr.size() == 10')
    expect(dateFn).toContain('^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$')
    expect(monthFn).toContain('monthKey.size() == 7')
    expect(monthFn).toContain('^[0-9]{4}-(0[1-9]|1[0-2])$')
  })

  it('T2-SEC-02: transactions enforce amount > 0 and note <= 300 chars', () => {
    const txValidator = extractRuleBlock(rulesSrc, /function\s+isValidTransaction\s*\(data\)/)
    expect(txValidator).toContain('data.amount is number')
    expect(txValidator).toContain('data.amount > 0')
    expect(txValidator).toContain('isBoundedString(data.note, 300)')
  })

  it('T2-SEC-03: private pockets enforce readableUids.size() == 1 && writableUids.size() == 1', () => {
    const pocketValidator = extractRuleBlock(rulesSrc, /function\s+isValidPocket\s*\(data\)/)
    expect(pocketValidator).toContain(
      "data.visibility != 'private' || (data.readableUids.size() == 1 && data.writableUids.size() == 1)",
    )
    expect(pocketValidator).toContain('data.writableUids.hasOnly(data.readableUids)')
  })

  it('T2-SEC-04: pockets update prevents non-owner from mutating readableUids, writableUids, visibility, coupleId, or archived', () => {
    const pocketsBlock = extractRuleBlock(rulesSrc, /match\s+\/pockets\/\{pocketId\}/)
    expect(pocketsBlock).toContain(
      "areImmutableFieldsUnchanged(['readableUids', 'writableUids', 'visibility', 'coupleId', 'archived'])",
    )
    expect(pocketsBlock).toContain("areImmutableFieldsUnchanged(['id', 'ownerUid', 'createdAt'])")
  })

  it('T2-SEC-05: pockets create enforces archived == false & ownerUid == uid(), transactions create enforces createdByUid == uid()', () => {
    const pocketsBlock = extractRuleBlock(rulesSrc, /match\s+\/pockets\/\{pocketId\}/)
    const txBlock = extractRuleBlock(rulesSrc, /match\s+\/transactions\/\{txId\}/)
    expect(pocketsBlock).toContain('request.resource.data.archived == false')
    expect(pocketsBlock).toContain('request.resource.data.ownerUid == uid()')
    expect(txBlock).toContain('request.resource.data.createdByUid == uid()')
  })

  it('T2-SEC-06: users update locks profile.createdAt and rejects unknown top-level keys', () => {
    const usersBlock = extractRuleBlock(rulesSrc, /match\s+\/users\/\{userId\}/)
    expect(usersBlock).toContain('request.resource.data.profile.createdAt == resource.data.profile.createdAt')
    expect(usersBlock).toContain("hasOnlyAllowedFields(['uid', 'profile', 'settings', 'billing', 'couple'])")
  })
})

// ===========================================================================
// Live Emulator Execution (@firebase/rules-unit-testing when reachable)
// ===========================================================================
const capResult = await capPromise
const describeLive =
  capResult.hasRulesUnitTesting && capResult.emulatorReachable ? describe : describe.skip

describeLive('Area 11: Live Firestore Emulator Security Rules Tests (T1-SEC-01..06 & T2-SEC-01..06)', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let testEnv: any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let assertSucceeds: (p: Promise<unknown>) => Promise<unknown>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let assertFails: (p: Promise<unknown>) => Promise<unknown>

  const validUserPayload = (uid: string) => ({
    uid,
    profile: {
      displayName: uid,
      email: `${uid}@example.com`,
      photoURL: null,
      locale: 'id',
      currency: 'IDR',
      createdAt: 1764840000000,
    },
    settings: {
      lastUsedPocketId: `pocket-main-${uid.slice(0, 8)}`,
      hideAmounts: false,
    },
  })

  const validPocketPayload = (ownerUid: string, overrides: Record<string, unknown> = {}) => ({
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
    createdAt: 1764840000000,
    ...overrides,
  })

  const validTxPayload = (uid: string, overrides: Record<string, unknown> = {}) => ({
    pocketId: 'p-a',
    type: 'expense',
    amount: 10_000,
    categoryId: 'makan',
    note: 'Kopi',
    date: '2026-12-04',
    monthKey: '2026-12',
    createdByUid: uid,
    createdByName: 'User',
    readableUids: [uid],
    writableUids: [uid],
    createdAt: 1764840000000,
    ...overrides,
  })

  beforeAll(async () => {
    const pkg = '@firebase/rules-unit-testing'
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rut: any = await import(pkg)
    assertSucceeds = rut.assertSucceeds
    assertFails = rut.assertFails
    testEnv = await rut.initializeTestEnvironment({
      projectId: 'expense-saas-kita-test',
      firestore: {
        rules: rulesSrc,
        host: capResult.host,
        port: capResult.port,
      },
    })
  })

  afterAll(async () => {
    if (testEnv) await testEnv.cleanup()
  })

  it('Live T1-SEC-01..06 & T2-SEC-01..06 against Firestore Emulator', async () => {
    await testEnv.clearFirestore()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await testEnv.withSecurityRulesDisabled(async (ctx: any) => {
      const db = ctx.firestore()
      await db.doc('users/uidB').set(validUserPayload('uidB'))
      await db.doc('pockets/p-b-priv').set(validPocketPayload('uidB'))
      await db.doc('pockets/p-ro').set(
        validPocketPayload('uidA', {
          visibility: 'readonly',
          readableUids: ['uidA', 'uidB'],
          writableUids: ['uidA'],
        }),
      )
      await db.doc('pockets/p-shared').set(
        validPocketPayload('uidA', {
          visibility: 'shared',
          coupleId: 'c1',
          readableUids: ['uidA', 'uidB'],
          writableUids: ['uidA', 'uidB'],
        }),
      )
      await db.doc('couples/c1').set({ memberUids: ['uidA', 'uidB'] })
      await db.doc('coupleInvites/KITA7X').set({ code: 'KITA7X', inviterUid: 'uidA' })
      await db.doc('system/launchConfig').set({ lifetimeSeatsClaimed: 10 })
    })

    const dbA = testEnv.authenticatedContext('uidA').firestore()
    const dbB = testEnv.authenticatedContext('uidB').firestore()
    const dbC = testEnv.authenticatedContext('uidC').firestore()
    const dbUnauth = testEnv.unauthenticatedContext().firestore()

    // T1-SEC-01: cross-tenant deny
    await assertFails(dbA.doc('users/uidB').get())
    await assertFails(dbA.doc('pockets/p-b-priv').get())

    // T1-SEC-02 & T1-SEC-03: users create/read + billing/couple/delete deny
    await assertSucceeds(dbA.doc('users/uidA').set(validUserPayload('uidA')))
    await assertSucceeds(dbA.doc('users/uidA').get())
    await assertFails(dbA.doc('users/uidA').update({ billing: { plan: 'pro_lifetime' } }))
    await assertFails(dbA.doc('users/uidA').delete())
    await assertFails(dbC.doc('users/uidC').set({ ...validUserPayload('uidC'), billing: { plan: 'pro_lifetime' } }))

    // T1-SEC-04: readonly pocket read allowed, update denied
    await assertSucceeds(dbB.doc('pockets/p-ro').get())
    await assertFails(dbB.doc('pockets/p-ro').update({ name: 'Hacked' }))

    // T1-SEC-05: couples, coupleInvites, system/launchConfig
    await assertSucceeds(dbA.doc('couples/c1').get())
    await assertFails(dbC.doc('couples/c1').get())
    await assertFails(dbA.doc('couples/c1').set({ memberUids: ['uidA'] }))
    await assertFails(dbA.doc('coupleInvites/KITA7X').get())
    await assertSucceeds(dbA.doc('system/launchConfig').get())
    await assertSucceeds(dbUnauth.doc('system/launchConfig').get())
    await assertFails(dbA.collection('system').get())
    await assertFails(dbA.doc('system/launchConfig').set({ lifetimeSeatsClaimed: 0 }))

    // T1-SEC-06 & T2-SEC-01 & T2-SEC-02: transactions
    await assertSucceeds(dbA.doc('transactions/tx-ok').set(validTxPayload('uidA')))
    await assertFails(dbA.doc('transactions/tx-bad-month').set(validTxPayload('uidA', { monthKey: '2026-11' })))
    await assertFails(dbA.doc('transactions/tx-zero').set(validTxPayload('uidA', { amount: 0 })))
    await assertFails(dbA.doc('transactions/tx-long').set(validTxPayload('uidA', { note: 'x'.repeat(301) })))

    // T2-SEC-03, T2-SEC-04, T2-SEC-05: pockets invariants
    await assertFails(
      dbA.doc('pockets/p-priv-2').set(validPocketPayload('uidA', { readableUids: ['uidA', 'uidB'] })),
    )
    await assertFails(dbB.doc('pockets/p-shared').update({ visibility: 'private' }))
    await assertFails(dbA.doc('pockets/p-arch').set(validPocketPayload('uidA', { archived: true })))

    // T2-SEC-06: users createdAt & unknown field
    await assertFails(dbA.doc('users/uidA').update({ isAdmin: true }))
    await assertFails(
      dbA.doc('users/uidA').update({
        profile: { ...validUserPayload('uidA').profile, createdAt: 1 },
      }),
    )
  })
})
