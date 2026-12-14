import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  BATCH_OP_LIMIT,
  buildCommitOperations,
  formatEpochToWibDate,
  getMainPocketId,
  parseCliArgs,
  parseTimestampMs,
  resolveTxDateAndCreatedAt,
  runMigration,
  transformMarriedToolsData,
  truncateCodePoints,
  validateMigratedBundle,
} from './migrate-from-married-tools.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLI_PATH = resolve(__dirname, 'migrate-from-married-tools.mjs')
const FIXTURE_PATH = resolve(__dirname, 'fixtures', 'sample-married-tools.json')
const FIXTURE_DATA = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'))

function runCli(args) {
  return execFileSync(process.execPath, [CLI_PATH, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function runCliExpectFailure(args) {
  try {
    execFileSync(process.execPath, [CLI_PATH, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    assert.fail(`Expected CLI to fail for args: ${args.join(' ')}`)
  } catch (err) {
    assert.notEqual(err.status, 0)
    return `${err.stdout || ''}${err.stderr || ''}`
  }
}

test('CLI dry-run on fixture exits 0, writes valid --out-report, and makes zero live writes', () => {
  const tempDir = mkdtempSync(join(__dirname, '.tmp-test-'))
  const reportPath = join(tempDir, 'dry-run-report.json')
  try {
    const stdout = runCli([
      '--input-file',
      FIXTURE_PATH,
      '--target-uid',
      'test-uid-12345678',
      '--owner-email',
      'partner_a@example.com',
      '--out-report',
      reportPath,
    ])

    assert.match(stdout, /Migration DRY-RUN Report/)
    assert.match(stdout, /Validation\s+: PASSED/)
    assert.ok(existsSync(reportPath), 'Report file should be written')

    const report = JSON.parse(readFileSync(reportPath, 'utf8'))
    assert.equal(report.meta.dryRun, true)
    assert.equal(report.meta.targetUid, 'test-uid-12345678')
    assert.equal(report.meta.targetName, 'partner_a')
    assert.equal(report.meta.mainPocketId, 'pocket-main-test-uid')
    assert.equal(report.validation.valid, true)
    assert.deepEqual(report.validation.errors, [])

    // 4 partner_a pockets (1 partner_b filtered out)
    assert.equal(report.summary.migratedPockets, 4)
    assert.equal(report.summary.filteredOutPockets, 1)
    // 2 custom expenseCategories + 2 auto-created legacy ('pakaian', 'pernikahan')
    assert.equal(report.summary.migratedCategories, 4)
    assert.equal(report.summary.legacyCategoryAutoCreated, 2)
    // 9 partner_a expenses: 2 skipped (0, -5000) -> 7 migrated; 1 partner_b filtered out
    assert.equal(report.summary.filteredOutExpenses, 1)
    assert.equal(report.summary.skippedTransactions, 2)
    assert.equal(report.summary.migratedTransactions, 7)

    // Verify remap stats
    assert.equal(report.summary.nullOrEmptyPocketRemaps, 2)
    assert.equal(report.summary.orphanedPocketRemaps, 1)
    assert.equal(report.summary.crossOwnerPocketRemaps, 1)
    assert.equal(report.summary.unknownCategoryFallbacks, 1)
    assert.equal(report.summary.noteTruncations, 1)

    // Re-validate independently
    assert.equal(validateMigratedBundle(report).valid, true)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
})

test('transformMarriedToolsData handles pocket nilai/value/null/string and exact 15 keys', () => {
  const result = transformMarriedToolsData(FIXTURE_DATA, {
    targetUid: 'uid-alpha-9999',
    ownerEmail: 'PARTNER_A@example.com', // case-insensitive
    mode: 'wallet',
  })

  assert.equal(result.pockets.length, 4)
  const expectedKeys = [
    'id',
    'ownerUid',
    'coupleId',
    'name',
    'color',
    'icon',
    'mode',
    'visibility',
    'initialBalance',
    'monthlyBudget',
    'targetAmount',
    'archived',
    'readableUids',
    'writableUids',
    'createdAt',
  ].sort()

  for (const p of result.pockets) {
    assert.deepEqual(Object.keys(p).sort(), expectedKeys)
    assert.equal(p.ownerUid, 'uid-alpha-9999')
    assert.equal(p.coupleId, null)
    assert.equal(p.icon, '👛')
    assert.equal(p.mode, 'wallet')
    assert.equal(p.visibility, 'private')
    assert.equal(p.monthlyBudget, null)
    assert.equal(p.targetAmount, null)
    assert.equal(p.archived, false)
    assert.deepEqual(p.readableUids, ['uid-alpha-9999'])
    assert.deepEqual(p.writableUids, ['uid-alpha-9999'])
    assert.ok(p.createdAt > 0)
  }

  const byName = Object.fromEntries(result.pockets.map((p) => [p.name, p]))
  assert.equal(byName['Belanja Bulanan'].initialBalance, 5000000)
  assert.equal(byName['Tabungan Gaji'].initialBalance, 8600000) // legacy `value`
  assert.equal(byName['Dana Darurat'].initialBalance, 0) // `nilai: null`
  assert.equal(byName['Jajan & Kopi'].initialBalance, 1500000) // numeric string
})

test('budget mode sets initialBalance=0 by default or numericNilai with --initial-balance-from-budget', () => {
  const budgetDefault = transformMarriedToolsData(FIXTURE_DATA, {
    targetUid: 'uid-budget-1',
    ownerEmail: 'partner_a@example.com',
    mode: 'budget',
    initialBalanceFromBudget: false,
  })
  const byNameDefault = Object.fromEntries(budgetDefault.pockets.map((p) => [p.name, p]))
  assert.equal(byNameDefault['Belanja Bulanan'].mode, 'budget')
  assert.equal(byNameDefault['Belanja Bulanan'].initialBalance, 0)
  assert.equal(byNameDefault['Belanja Bulanan'].monthlyBudget, 5000000)
  assert.equal(byNameDefault['Dana Darurat'].monthlyBudget, null) // 0 -> null

  const budgetWithInitial = transformMarriedToolsData(FIXTURE_DATA, {
    targetUid: 'uid-budget-1',
    ownerEmail: 'partner_a@example.com',
    mode: 'budget',
    initialBalanceFromBudget: true,
  })
  const byNameInitial = Object.fromEntries(budgetWithInitial.pockets.map((p) => [p.name, p]))
  assert.equal(byNameInitial['Belanja Bulanan'].initialBalance, 5000000)
  assert.equal(byNameInitial['Belanja Bulanan'].monthlyBudget, 5000000)
})

test('category resolution enforces <=50 char IDs and respects --legacy-cat-policy', () => {
  const customPolicy = transformMarriedToolsData(FIXTURE_DATA, {
    targetUid: 'uid-cats-1234',
    ownerEmail: 'partner_a@example.com',
    legacyCatPolicy: 'custom',
  })

  assert.equal(validateMigratedBundle(customPolicy).valid, true)
  for (const c of customPolicy.categories) {
    assert.ok(c.id.length >= 1 && c.id.length <= 50, `Category ID too long: ${c.id}`)
    assert.equal(c.isCustom, true)
    assert.equal(c.ownerUid, 'uid-cats-1234')
    assert.equal(c.coupleId, null)
    assert.deepEqual(c.readableUids, ['uid-cats-1234'])
  }

  // Long slug mapped deterministically <= 50 chars and referenced by transaction
  const longSlug =
    'custom_super_long_custom_category_slug_that_exceeds_fifty_characters_limit_1720000200000'
  const mappedLongCatId = customPolicy.mappings.categories[longSlug]
  assert.ok(mappedLongCatId && mappedLongCatId.length <= 50)
  const streamingTx = customPolicy.transactions.find((t) => t.amount === 149000)
  assert.equal(streamingTx.categoryId, mappedLongCatId)

  // Legacy 'pakaian' & 'pernikahan' created as custom categories
  const pakaianTx = customPolicy.transactions.find((t) => t.amount === 250000)
  const weddingTx = customPolicy.transactions.find((t) => t.amount === 1500000)
  assert.ok(pakaianTx.categoryId.startsWith('mig-cat-uid-cats-pakaian'))
  assert.ok(weddingTx.categoryId.startsWith('mig-cat-uid-cats-pernikahan'))

  // Policy 'lainnya' maps them directly to 'lainnya'
  const lainnyaPolicy = transformMarriedToolsData(FIXTURE_DATA, {
    targetUid: 'uid-cats-1234',
    ownerEmail: 'partner_a@example.com',
    legacyCatPolicy: 'lainnya',
  })
  assert.equal(lainnyaPolicy.categories.length, 2)
  const pakaianTx2 = lainnyaPolicy.transactions.find((t) => t.amount === 250000)
  const weddingTx2 = lainnyaPolicy.transactions.find((t) => t.amount === 1500000)
  assert.equal(pakaianTx2.categoryId, 'lainnya')
  assert.equal(weddingTx2.categoryId, 'lainnya')
})

test('transaction edge cases: WIB ISO date, timestamp fallback, note truncation, type, pocketId remaps', () => {
  const result = transformMarriedToolsData(FIXTURE_DATA, {
    targetUid: 'test-uid-12345678',
    ownerEmail: 'partner_a@example.com',
  })
  const mainPocketId = getMainPocketId('test-uid-12345678')

  const byAmount = new Map(result.transactions.map((t) => [t.amount, t]))

  // Missing type -> expense
  assert.equal(byAmount.get(45000).type, 'expense')
  // Income preserved
  assert.equal(byAmount.get(12000000).type, 'income')
  // Numeric string coerced
  assert.equal(byAmount.get(75000).amount, 75000)
  // Null note -> '' and null pocketId -> Dompet Utama
  assert.equal(byAmount.get(149000).note, '')
  assert.equal(byAmount.get(149000).pocketId, mainPocketId)
  // ISO UTC 2026-07-05T20:00:00Z -> WIB 2026-07-06, timestamp 0 -> positive createdAt
  assert.equal(byAmount.get(250000).date, '2026-07-06')
  assert.equal(byAmount.get(250000).monthKey, '2026-07')
  assert.ok(byAmount.get(250000).createdAt > 0)
  assert.equal(byAmount.get(250000).pocketId, mainPocketId)
  // Missing date + Firestore {seconds, nanoseconds} -> valid YYYY-MM-DD + note <= 300
  const tx1500k = byAmount.get(1500000)
  assert.match(tx1500k.date, /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)
  assert.equal(tx1500k.monthKey, tx1500k.date.slice(0, 7))
  assert.equal(tx1500k.note.length, 300)
  assert.equal(tx1500k.pocketId, mainPocketId)
  // Cross-owner pocket + unknown category -> Dompet Utama + 'lainnya'
  assert.equal(byAmount.get(60000).pocketId, mainPocketId)
  assert.equal(byAmount.get(60000).categoryId, 'lainnya')
})

test('idempotency and multi-tenant UID isolation', () => {
  const run1 = transformMarriedToolsData(FIXTURE_DATA, {
    targetUid: 'user-aaaa-1111',
    ownerEmail: 'partner_a@example.com',
  })
  const run2 = transformMarriedToolsData(FIXTURE_DATA, {
    targetUid: 'user-aaaa-1111',
    ownerEmail: 'partner_a@example.com',
  })
  assert.deepEqual(run1, run2)

  const otherUser = transformMarriedToolsData(FIXTURE_DATA, {
    targetUid: 'user-bbbb-2222',
    ownerEmail: 'partner_a@example.com',
  })
  assert.notEqual(run1.pockets[0].id, otherUser.pockets[0].id)
  assert.notEqual(run1.categories[0].id, otherUser.categories[0].id)
  assert.notEqual(run1.transactions[0].id, otherUser.transactions[0].id)
})

test('validateMigratedBundle rejects firestore.rules violations', () => {
  const valid = transformMarriedToolsData(FIXTURE_DATA, {
    targetUid: 'uid-check-1',
    ownerEmail: 'partner_a@example.com',
  })
  assert.equal(validateMigratedBundle(valid).valid, true)

  // Forbidden billing on userDoc create
  const badUser = structuredClone(valid)
  badUser.bootstrap.userDoc.billing = { plan: 'pro_lifetime' }
  assert.equal(validateMigratedBundle(badUser).valid, false)

  // Non-positive tx amount
  const badAmount = structuredClone(valid)
  badAmount.transactions[0].amount = 0
  assert.equal(validateMigratedBundle(badAmount).valid, false)

  // Mismatched monthKey
  const badMonth = structuredClone(valid)
  badMonth.transactions[0].monthKey = '1999-01'
  assert.equal(validateMigratedBundle(badMonth).valid, false)

  // Category ID > 50 chars
  const badCatLen = structuredClone(valid)
  badCatLen.categories[0].id = 'c'.repeat(51)
  assert.equal(validateMigratedBundle(badCatLen).valid, false)

  // Archived true on pocket create
  const badPocket = structuredClone(valid)
  badPocket.pockets[0].archived = true
  assert.equal(validateMigratedBundle(badPocket).valid, false)
})

test('safety guards reject unsafe --commit combinations', () => {
  assert.throws(
    () => parseCliArgs(['--target-uid', 'uid-1', '--commit']),
    /--confirm-uid/,
  )
  assert.throws(
    () => parseCliArgs(['--target-uid', 'uid-1', '--commit', '--confirm-uid', 'uid-2']),
    /does not match/,
  )
  assert.throws(
    () =>
      parseCliArgs([
        '--target-uid',
        'uid-1',
        '--input-file',
        FIXTURE_PATH,
        '--commit',
        '--confirm-uid',
        'uid-1',
      ]),
    /Refusing --commit when --input-file is used/,
  )
  assert.throws(
    () =>
      parseCliArgs([
        '--target-uid',
        'uid-1',
        '--dry-run',
        '--commit',
        '--confirm-uid',
        'uid-1',
      ]),
    /Cannot specify both/,
  )

  const stderr1 = runCliExpectFailure(['--target-uid', 'uid-1', '--commit'])
  assert.match(stderr1, /--confirm-uid/)

  const stderr2 = runCliExpectFailure([
    '--target-uid',
    'uid-1',
    '--commit',
    '--confirm-uid',
    'uid-wrong',
  ])
  assert.match(stderr2, /does not match/)
})

test('runMigration commit flow preserves existing createdAt, skips existing bootstrap, and chunks >450 ops', async () => {
  // Generate 500 synthetic expenses to verify batch chunking (> 450 ops)
  const manyExpenses = Array.from({ length: 500 }, (_, i) => ({
    id: `exp-bulk-${i}`,
    amount: 1000 + i,
    category: 'makan',
    note: `Bulk ${i}`,
    date: '2026-08-01',
    pocketId: 'pkt-1',
    timestamp: 1785560000000 + i,
  }))

  const existingDocs = new Map([
    ['users/uid-mock-1', { uid: 'uid-mock-1' }],
    ['transactions/mig-exp-uid-mock-exp-bulk-0', { createdAt: 1111111111111 }],
  ])

  const committedBatches = []
  const report = await runMigration(
    {
      targetUid: 'uid-mock-1',
      ownerEmail: null,
      targetName: 'Tester',
      mode: 'wallet',
      initialBalanceFromBudget: false,
      legacyCatPolicy: 'custom',
      commit: true,
      confirmUid: 'uid-mock-1',
    },
    {
      skipDotEnv: true,
      sourceReader: async () => ({
        sourceProjectId: 'married-tools-kita',
        data: {
          pockets: [{ id: 'pkt-1', name: 'Kas', color: '#7AAF8E', nilai: 100000 }],
          expenses: manyExpenses,
          expenseCategories: [],
        },
      }),
      targetWriter: async () => ({
        projectId: 'expense-saas-kita',
        async getExistingDoc(colName, docId) {
          return existingDocs.get(`${colName}/${docId}`) ?? null
        },
        async commitOperations(ops) {
          for (let i = 0; i < ops.length; i += BATCH_OP_LIMIT) {
            committedBatches.push(ops.slice(i, i + BATCH_OP_LIMIT))
          }
        },
      }),
    },
  )

  // users/uid-mock-1 skipped (exists); mainPocket (1) + pkt-1 (1) + 500 tx = 502 ops -> 2 batches (450 + 52)
  assert.equal(report.meta.committedOps, 502)
  assert.equal(committedBatches.length, 2)
  assert.equal(committedBatches[0].length, 450)
  assert.equal(committedBatches[1].length, 52)

  const allOps = committedBatches.flat()
  assert.equal(
    allOps.some((op) => op.collection === 'users'),
    false,
    'Existing users doc must not be overwritten',
  )
  assert.equal(
    allOps.some((op) => op.collection === 'pockets' && op.id === getMainPocketId('uid-mock-1')),
    true,
    'Missing Dompet Utama should be created',
  )
  const bulk0Op = allOps.find((op) => op.id === 'mig-exp-uid-mock-exp-bulk-0')
  assert.equal(bulk0Op.data.createdAt, 1111111111111, 'Existing createdAt must be preserved')
})

test('[1F] duplicate pocket IDs colliding with -1/-2 resolve cleanly without infinite loop', () => {
  const result = transformMarriedToolsData(
    {
      pockets: [
        { id: 'dup', name: 'P1', nilai: 100 },
        { id: 'dup-1', name: 'P2', nilai: 200 },
        { id: 'dup-2', name: 'P3', nilai: 300 },
        { id: 'dup', name: 'P4', nilai: 400 },
      ],
      expenseCategories: [],
      expenses: [],
    },
    { targetUid: 'uid-dup-1234' },
  )
  assert.equal(result.pockets.length, 4)
  assert.equal(new Set(result.pockets.map((p) => p.id)).size, 4)
  assert.equal(validateMigratedBundle(result).valid, true)
})

test('[4B] astral/emoji truncation preserves surrogate pairs and validateMigratedBundle rejects lone surrogates', () => {
  const longOwnerEmail = `${'m'.repeat(155)}😀@example.com`
  const result = transformMarriedToolsData(
    {
      pockets: [
        {
          id: 'p-emoji',
          name: `${'a'.repeat(59)}😀`,
          icon: `${'x'.repeat(15)}😀`,
          nilai: 1000,
          ownerEmail: longOwnerEmail,
        },
      ],
      expenseCategories: [
        {
          id: 'c-emoji',
          value: 'custom_emoji_cat',
          label: `${'b'.repeat(49)}😀`,
          emoji: `${'e'.repeat(15)}😀`,
        },
      ],
      expenses: [
        {
          id: 'e-boundary',
          amount: 10000,
          category: 'custom_emoji_cat',
          note: `${'n'.repeat(299)}😀`,
          date: '2026-07-05',
          pocketId: 'p-emoji',
          ownerEmail: longOwnerEmail,
        },
        {
          id: 'e-300-emojis',
          amount: 20000,
          category: 'makan',
          note: '😀'.repeat(300),
          date: '2026-07-05',
          pocketId: 'p-emoji',
          ownerEmail: longOwnerEmail,
        },
      ],
    },
    {
      targetUid: 'uid-emoji-1',
      targetName: `${'u'.repeat(79)}😀`,
      ownerEmail: longOwnerEmail,
    },
  )

  assert.equal(validateMigratedBundle(result).valid, true)
  const fieldsToCheck = [
    result.pockets[0].name,
    result.pockets[0].icon,
    result.categories[0].label,
    result.categories[0].emoji,
    result.transactions[0].note,
    result.transactions[1].note,
    result.bootstrap.userDoc.profile.displayName,
    result.bootstrap.userDoc.profile.email,
  ]
  for (const val of fieldsToCheck) {
    assert.equal(val.isWellFormed(), true, `Expected well-formed string, got: ${JSON.stringify(val)}`)
  }
  assert.equal(Array.from(result.transactions[1].note).length, 300)
  assert.equal(truncateCodePoints('abc\uD800def', 10).isWellFormed(), true)

  // Manually introduce lone surrogate and code-point overflow -> validator must reject
  const loneSurrogateNote = structuredClone(result)
  loneSurrogateNote.transactions[0].note = 'bad\uD800'
  assert.equal(validateMigratedBundle(loneSurrogateNote).valid, false)

  const loneSurrogatePocket = structuredClone(result)
  loneSurrogatePocket.pockets[0].name = 'bad\uDC00'
  assert.equal(validateMigratedBundle(loneSurrogatePocket).valid, false)

  const overCodePointLimit = structuredClone(result)
  overCodePointLimit.transactions[1].note = '😀'.repeat(301)
  assert.equal(validateMigratedBundle(overCodePointLimit).valid, false)
})

test('[1E] getMainPocketId sanitizes "/" and parseCliArgs/validateMigratedBundle reject invalid doc IDs', () => {
  assert.equal(getMainPocketId('test-uid-12345678'), 'pocket-main-test-uid')
  assert.equal(getMainPocketId('abc/defg1234'), 'pocket-main-abc_defg')
  assert.equal(getMainPocketId('abc/defg1234').includes('/'), false)

  assert.throws(() => parseCliArgs(['--target-uid', 'abc/def']), /Invalid --target-uid/)
  assert.throws(() => parseCliArgs(['--target-uid', '.']), /Invalid --target-uid/)
  assert.throws(() => parseCliArgs(['--target-uid', '..']), /Invalid --target-uid/)

  const base = transformMarriedToolsData(FIXTURE_DATA, {
    targetUid: 'uid-valid-1',
    ownerEmail: 'partner_a@example.com',
  })
  assert.equal(validateMigratedBundle(base).valid, true)

  const slashMain = structuredClone(base)
  slashMain.bootstrap.mainPocket.id = 'pocket-main-a/b'
  assert.equal(validateMigratedBundle(slashMain).valid, false)

  const dotPocket = structuredClone(base)
  dotPocket.pockets[0].id = '..'
  assert.equal(validateMigratedBundle(dotPocket).valid, false)

  const slashCat = structuredClone(base)
  slashCat.categories[0].id = 'cat/1'
  assert.equal(validateMigratedBundle(slashCat).valid, false)

  const slashTx = structuredClone(base)
  slashTx.transactions[0].id = 'tx/1'
  assert.equal(validateMigratedBundle(slashTx).valid, false)

  const badTargetUidBundle = transformMarriedToolsData(
    { pockets: [], expenseCategories: [], expenses: [] },
    { targetUid: 'abc/defg1234' },
  )
  assert.equal(validateMigratedBundle(badTargetUidBundle).valid, false)
})

test('[3D2, 3D4] extreme timestamps and malformed .toDate()/.toMillis() do not crash', () => {
  assert.equal(parseTimestampMs({ toDate: () => null }), null)
  assert.equal(parseTimestampMs({ toDate: () => 'not-a-date' }), null)
  assert.equal(
    parseTimestampMs({
      toDate: () => {
        throw new Error('boom')
      },
    }),
    null,
  )
  assert.equal(
    parseTimestampMs({
      toMillis: () => {
        throw new Error('boom')
      },
    }),
    null,
  )
  assert.equal(formatEpochToWibDate(8.64e15), null)
  assert.equal(formatEpochToWibDate(-8.64e15 - 8 * 3600 * 1000), null)

  const result = transformMarriedToolsData(
    {
      pockets: [],
      expenseCategories: [],
      expenses: [
        { id: 'e-max', amount: 1000, category: 'makan', timestamp: 8.64e15 },
        { id: 'e-null-todate', amount: 1000, category: 'makan', timestamp: { toDate: () => null } },
      ],
    },
    { targetUid: 'uid-ts-1' },
  )
  assert.equal(result.transactions.length, 0)
  assert.equal(result.summary.skippedTransactions, 2)
})

test('[3B2] invalid ISO calendar dates do not silently roll over', () => {
  assert.equal(resolveTxDateAndCreatedAt('2026-02-30T10:00:00Z', null, null).dateSource, 'unrecoverable')
  assert.equal(resolveTxDateAndCreatedAt('2026-02-29T10:00:00Z', null, null).dateSource, 'unrecoverable')
  assert.equal(resolveTxDateAndCreatedAt('2026-13-01T00:00:00Z', null, null).dateSource, 'unrecoverable')

  const validWib = resolveTxDateAndCreatedAt('2026-07-05T17:00:00Z', null, null)
  assert.equal(validWib.date, '2026-07-06')
  assert.equal(validWib.dateSource, 'iso_date_wib')

  const leapWib = resolveTxDateAndCreatedAt('2024-02-29T18:00:00Z', null, null)
  assert.equal(leapWib.date, '2024-03-01')
  assert.equal(leapWib.dateSource, 'iso_date_wib')
})

test('[2C, 2F] default category slugs are not hijacked by cat.id and duplicate categories without value dedup', () => {
  const result = transformMarriedToolsData(
    {
      pockets: [],
      expenseCategories: [
        { id: 'makan', value: 'custom_snack_malam', label: 'Snack Malam' },
        { id: 'dup-no-val', label: 'First' },
        { id: 'dup-no-val', label: 'Second' },
      ],
      expenses: [
        { id: 'e1', amount: 15000, category: 'makan', date: '2026-07-05' },
        { id: 'e2', amount: 20000, category: 'custom_snack_malam', date: '2026-07-05' },
        { id: 'e3', amount: 25000, category: 'dup-no-val', date: '2026-07-05' },
      ],
    },
    { targetUid: 'uid-cat-prec' },
  )

  assert.equal(result.categories.length, 2)
  assert.equal(result.transactions[0].categoryId, 'makan')
  assert.equal(result.transactions[1].categoryId, result.categories[0].id)
  assert.equal(result.transactions[2].categoryId, result.categories[1].id)
  assert.ok(result.warnings.some((w) => w.includes('Duplicate expenseCategory id "dup-no-val"')))
})

test('[3E] boolean/array/object/non-finite values are rejected in numeric amount and nilai/value', () => {
  const result = transformMarriedToolsData(
    {
      pockets: [
        { id: 'p-bool', name: 'Bool', nilai: true },
        { id: 'p-arr', name: 'Arr', nilai: [5000] },
        { id: 'p-obj', name: 'Obj', value: { v: 100 } },
      ],
      expenseCategories: [],
      expenses: [
        { id: 'e-bool', amount: true, category: 'makan', date: '2026-07-05' },
        { id: 'e-false', amount: false, category: 'makan', date: '2026-07-05' },
        { id: 'e-arr', amount: [5000], category: 'makan', date: '2026-07-05' },
        { id: 'e-obj', amount: { v: 5000 }, category: 'makan', date: '2026-07-05' },
        { id: 'e-inf', amount: Infinity, category: 'makan', date: '2026-07-05' },
        { id: 'e-nan', amount: NaN, category: 'makan', date: '2026-07-05' },
      ],
    },
    { targetUid: 'uid-num-1' },
  )

  assert.equal(result.pockets.every((p) => p.initialBalance === 0), true)
  assert.equal(result.transactions.length, 0)
  assert.equal(result.summary.skippedTransactions, 6)
})

test('buildCommitOperations preserves category without createdAt and shared/archived pocket fields', async () => {
  const bundle = transformMarriedToolsData(
    {
      pockets: [{ id: 'pkt-shared', name: 'Shared Pocket', nilai: 100000 }],
      expenseCategories: [{ id: 'cat-custom', value: 'custom_kopi', label: 'Kopi' }],
      expenses: [
        { id: 'exp-1', amount: 15000, category: 'custom_kopi', pocketId: 'pkt-shared', date: '2026-07-05' },
      ],
    },
    { targetUid: 'uid-preserve-1' },
  )

  const pocketId = bundle.pockets[0].id
  const catId = bundle.categories[0].id
  const txId = bundle.transactions[0].id

  const existingDocs = new Map([
    ['users/uid-preserve-1', { uid: 'uid-preserve-1' }],
    [`pockets/${bundle.meta.mainPocketId}`, { id: bundle.meta.mainPocketId }],
    [
      `pockets/${pocketId}`,
      {
        id: pocketId,
        createdAt: 1234567890,
        visibility: 'shared',
        coupleId: 'cpl-abc',
        readableUids: ['uid-preserve-1', 'partner-uid-2'],
        writableUids: ['uid-preserve-1', 'partner-uid-2'],
        archived: true,
      },
    ],
    [
      `categories/${catId}`,
      {
        id: catId,
        ownerUid: 'uid-preserve-1',
        coupleId: 'cpl-abc',
        readableUids: ['uid-preserve-1', 'partner-uid-2'],
        isCustom: true,
        // intentionally no createdAt
      },
    ],
    [
      `transactions/${txId}`,
      {
        id: txId,
        createdAt: 9876543210,
        readableUids: ['uid-preserve-1', 'partner-uid-2'],
        writableUids: ['uid-preserve-1', 'partner-uid-2'],
      },
    ],
  ])

  const ops = await buildCommitOperations(bundle, {
    async getExistingDoc(colName, docId) {
      return existingDocs.get(`${colName}/${docId}`) ?? null
    },
  })

  const pocketOp = ops.find((op) => op.collection === 'pockets' && op.id === pocketId)
  assert.equal(pocketOp.data.createdAt, 1234567890)
  assert.equal(pocketOp.data.visibility, 'shared')
  assert.equal(pocketOp.data.coupleId, 'cpl-abc')
  assert.deepEqual(pocketOp.data.readableUids, ['uid-preserve-1', 'partner-uid-2'])
  assert.deepEqual(pocketOp.data.writableUids, ['uid-preserve-1', 'partner-uid-2'])
  assert.equal(pocketOp.data.archived, true)

  const catOp = ops.find((op) => op.collection === 'categories' && op.id === catId)
  assert.equal('createdAt' in catOp.data, false, 'Must not inject createdAt when existing category omitted it')
  assert.equal(catOp.data.coupleId, 'cpl-abc')
  assert.deepEqual(catOp.data.readableUids, ['uid-preserve-1', 'partner-uid-2'])

  const txOp = ops.find((op) => op.collection === 'transactions' && op.id === txId)
  assert.equal(txOp.data.createdAt, 9876543210)
  assert.deepEqual(txOp.data.readableUids, ['uid-preserve-1', 'partner-uid-2'])
  assert.deepEqual(txOp.data.writableUids, ['uid-preserve-1', 'partner-uid-2'])
})
