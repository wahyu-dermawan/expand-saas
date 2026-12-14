import { describe, it, expect, beforeEach, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AuthScreen from '../src/components/AuthScreen'
import {
  assertMDeliverableExists,
  dynamicImportFromRoot,
  ensureBrowserGlobalsForSsr,
  readBufferFromRoot,
  readTextFromRoot,
  resolveFromRoot,
} from './helpers/testFixtures'

beforeEach(() => {
  ensureBrowserGlobalsForSsr()
})

function readPngDimensions(buf: Buffer): { width: number; height: number } {
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  expect(buf.subarray(0, 8).equals(pngSig)).toBe(true)
  expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR')
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  }
}

// ===========================================================================
// AREA 9: Auth, Public Landing Page, Onboarding & PWA Assets (#1, #19, #20)
// ===========================================================================
describe('Area 9: Auth, Public Landing Page, Onboarding & PWA — Tier 1 (Feature Coverage)', () => {
  it('T1-LP-01: LandingPage exists and renders pre-AuthScreen pricing + 200-seat counter + CTA (M3)', async () => {
    assertMDeliverableExists('src/components/LandingPage.tsx', 'M3 LandingPage component')
    const mod = await dynamicImportFromRoot<{ default: React.ComponentType<Record<string, unknown>> }>(
      'src/components/LandingPage.tsx',
    )
    const html = renderToStaticMarkup(
      React.createElement(mod!.default, {
        locale: 'id',
        onChangeLocale: () => undefined,
        onSignInClick: () => undefined,
        onSignUpClick: () => undefined,
        onLogin: () => undefined,
        onRegister: () => undefined,
      }),
    )
    expect(html.length).toBeGreaterThan(200)
    expect(html).toMatch(/200|Founding|Lifetime|299/i)

    const appSrc = readTextFromRoot('src/App.tsx')
    expect(appSrc).toContain('LandingPage')
  })

  it('T1-LP-02: AuthScreen supports back-to-LandingPage and initial mode props (M3)', () => {
    const src = readTextFromRoot('src/components/AuthScreen.tsx')
    const hasM3Props =
      (src.includes('onBack') || src.includes('onBackToLanding')) &&
      (src.includes('initialMode') || src.includes('defaultMode'))
    expect(
      hasM3Props,
      'Missing M3 deliverable: AuthScreen back-to-LandingPage and initialMode props',
    ).toBe(true)

    const html = renderToStaticMarkup(
      React.createElement(AuthScreen, { locale: 'id', onChangeLocale: () => undefined }),
    )
    expect(html).toContain('Expense Kita')
  })

  it('T1-LP-03: ensureUserBootstrap atomically creates users/{uid} (omitting billing/couple) and Dompet Utama', async () => {
    vi.resetModules()
    const batchSets: Array<{ path: string; data: Record<string, unknown> }> = []

    vi.doMock('../src/lib/firebase', () => ({
      isFirebaseConfigured: true,
      app: {},
      auth: {},
      db: { __mock: true },
    }))
    vi.doMock('firebase/auth', () => ({
      createUserWithEmailAndPassword: vi.fn(),
      sendPasswordResetEmail: vi.fn(),
      signInWithEmailAndPassword: vi.fn(),
      signOut: vi.fn(),
    }))
    vi.doMock('firebase/firestore', () => ({
      doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
      getDoc: async () => ({ exists: () => false }),
      writeBatch: () => ({
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          batchSets.push({ path: ref.path, data })
        },
        commit: async () => undefined,
      }),
    }))

    try {
      const { ensureUserBootstrap } = await import('../src/services/authService')
      await ensureUserBootstrap({
        uid: 'uid-123456789',
        email: 'wahyu@example.com',
        displayName: 'Wahyu',
        photoURL: null,
      } as never)

      const userWrite = batchSets.find((s) => s.path === 'users/uid-123456789')
      const pocketWrite = batchSets.find((s) => s.path === 'pockets/pocket-main-uid-1234')

      expect(userWrite).toBeDefined()
      expect(userWrite!.data).not.toHaveProperty('billing')
      expect(userWrite!.data).not.toHaveProperty('couple')
      expect((userWrite!.data.profile as Record<string, unknown>).currency).toBe('IDR')

      expect(pocketWrite).toBeDefined()
      expect(pocketWrite!.data.name).toBe('Dompet Utama')
      expect(pocketWrite!.data.visibility).toBe('private')
      expect(pocketWrite!.data.mode).toBe('wallet')
      expect(pocketWrite!.data.initialBalance).toBe(0)
      expect(pocketWrite!.data.readableUids).toEqual(['uid-123456789'])
      expect(pocketWrite!.data.writableUids).toEqual(['uid-123456789'])
    } finally {
      vi.doUnmock('../src/lib/firebase')
      vi.doUnmock('firebase/auth')
      vi.doUnmock('firebase/firestore')
      vi.resetModules()
    }
  })

  it('T1-LP-04: OnboardingModal exists, implements OnboardingModalProps, and renders tour when isOpen=true (M2)', async () => {
    assertMDeliverableExists('src/components/OnboardingModal.tsx', 'M2 OnboardingModal component')
    const mod = await dynamicImportFromRoot<{ default: React.ComponentType<Record<string, unknown>> }>(
      'src/components/OnboardingModal.tsx',
    )
    const htmlOpen = renderToStaticMarkup(
      React.createElement(mod!.default, {
        isOpen: true,
        locale: 'id',
        onClose: () => undefined,
        onQuickLogClick: () => undefined,
        onGoToPockets: () => undefined,
      }),
    )
    const htmlClosed = renderToStaticMarkup(
      React.createElement(mod!.default, {
        isOpen: false,
        locale: 'id',
        onClose: () => undefined,
      }),
    )
    const htmlEn = renderToStaticMarkup(
      React.createElement(mod!.default, {
        isOpen: true,
        locale: 'en',
        onClose: () => undefined,
      }),
    )
    expect(htmlOpen).toContain('Pocket &amp; 3 Level Privasi')
    expect(htmlEn).toContain('Pockets &amp; 3-Tier Privacy')
    expect(htmlClosed).toBe('')
  })

  it('T1-LP-05: PWA icons (192x192, 512x512, apple-touch-icon), manifest, and persistentLocalCache are configured (M2)', () => {
    assertMDeliverableExists('public/icon-192.png', 'M2 PWA icon 192x192')
    assertMDeliverableExists('public/icon-512.png', 'M2 PWA icon 512x512')
    assertMDeliverableExists('public/apple-touch-icon.png', 'M2 PWA apple-touch-icon')

    const viteCfg = readTextFromRoot('vite.config.ts')
    expect(viteCfg).toContain('/icon-192.png')
    expect(viteCfg).toContain('/icon-512.png')
    expect(viteCfg).toContain('/icon.svg')

    const indexHtml = readTextFromRoot('index.html')
    expect(indexHtml).toContain('apple-touch-icon')

    const firebaseSrc = readTextFromRoot('src/lib/firebase.ts')
    expect(firebaseSrc).toContain('persistentLocalCache')
    expect(firebaseSrc).toContain('persistentMultipleTabManager')
  })

  it('T1-LP-06: TopBar primary interactive month buttons meet >=44px touch target requirement (M2)', () => {
    const topBarSrc = readTextFromRoot('src/components/TopBar.tsx')
    const has44pxButtons =
      (topBarSrc.includes('h-11') || topBarSrc.includes('min-h-[44px]') || topBarSrc.includes('h-12')) &&
      !topBarSrc.includes('flex h-8 w-8 items-center justify-center rounded-xl')
    expect(
      has44pxButtons,
      'Missing M2 deliverable: TopBar month buttons upgraded from h-8 w-8 (32px) to >=44px touch targets',
    ).toBe(true)
  })
})

describe('Area 9: Auth, Public Landing Page, Onboarding & PWA — Tier 2 (Boundary & Corner Cases)', () => {
  it('T2-LP-01: LandingPage handles /api/launch-config offline/failure gracefully with fallback pricing (M3)', () => {
    assertMDeliverableExists('src/components/LandingPage.tsx', 'M3 LandingPage component')
    const lpSrc = readTextFromRoot('src/components/LandingPage.tsx')
    expect(lpSrc).toContain('/api/launch-config')
    expect(lpSrc).toMatch(/catch|fallback|299/i)
  })

  it('T2-LP-02: App persists OnboardingModal dismissal so it does not re-open on reload (M3)', () => {
    const appSrc = readTextFromRoot('src/App.tsx')
    expect(
      appSrc.includes('OnboardingModal') && appSrc.includes('localStorage'),
      'Missing M3 deliverable: App.tsx OnboardingModal persistence via localStorage',
    ).toBe(true)
  })

  it('T2-LP-03: App boots cleanly into local Demo workspace when Firebase env is not configured', async () => {
    vi.resetModules()
    vi.doMock('../src/lib/firebase', () => ({
      isFirebaseConfigured: false,
      app: null,
      auth: null,
      db: null,
    }))
    try {
      const { default: DemoApp } = await import('../src/App')
      const html = renderToStaticMarkup(React.createElement(DemoApp))
      expect(html).toContain('Dompet Utama')
      expect(html).toContain('Dana Liburan')
      expect(html).toContain('Beranda')
      expect(html).toContain('Pasangan')
      expect(html).not.toContain('Memuat Expense Kita')
    } finally {
      vi.doUnmock('../src/lib/firebase')
      vi.resetModules()
    }
  })

  it('T2-LP-04: ensureUserBootstrap is idempotent and no-ops when users/{uid} already exists', async () => {
    vi.resetModules()
    let committed = false

    vi.doMock('../src/lib/firebase', () => ({
      isFirebaseConfigured: true,
      app: {},
      auth: {},
      db: { __mock: true },
    }))
    vi.doMock('firebase/auth', () => ({
      createUserWithEmailAndPassword: vi.fn(),
      sendPasswordResetEmail: vi.fn(),
      signInWithEmailAndPassword: vi.fn(),
      signOut: vi.fn(),
    }))
    vi.doMock('firebase/firestore', () => ({
      doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
      getDoc: async () => ({ exists: () => true }),
      writeBatch: () => ({
        set: vi.fn(),
        commit: async () => {
          committed = true
        },
      }),
    }))

    try {
      const { ensureUserBootstrap } = await import('../src/services/authService')
      await ensureUserBootstrap({ uid: 'existing-uid', email: 'a@b.com' } as never)
      expect(committed).toBe(false)
    } finally {
      vi.doUnmock('../src/lib/firebase')
      vi.doUnmock('firebase/auth')
      vi.doUnmock('firebase/firestore')
      vi.resetModules()
    }
  })

  it('T2-LP-05: PNG icons have valid magic bytes and exact 192x192, 512x512, and 180x180 IHDR dimensions (M2)', () => {
    assertMDeliverableExists('public/icon-192.png', 'M2 public/icon-192.png')
    assertMDeliverableExists('public/icon-512.png', 'M2 public/icon-512.png')
    assertMDeliverableExists('public/apple-touch-icon.png', 'M2 public/apple-touch-icon.png')

    const dims192 = readPngDimensions(readBufferFromRoot('public/icon-192.png'))
    const dims512 = readPngDimensions(readBufferFromRoot('public/icon-512.png'))
    const dimsApple = readPngDimensions(readBufferFromRoot('public/apple-touch-icon.png'))
    expect(dims192).toEqual({ width: 192, height: 192 })
    expect(dims512).toEqual({ width: 512, height: 512 })
    expect(dimsApple).toEqual({ width: 180, height: 180 })
  })
})

// ===========================================================================
// AREA 10: Read-Only Migration Dry-Run & Launch Readiness (#21, #22)
// ===========================================================================
describe('Area 10: Read-Only Migration Dry-Run & Launch Readiness — Tier 1 (Feature Coverage)', () => {
  it('T1-MIG-01: migration CLI runs --dry-run against sample fixture with exit 0 and zero DB writes (M4)', () => {
    const scriptPath = assertMDeliverableExists(
      'scripts/migrate-from-married-tools.mjs',
      'M4 migration script',
    )
    const fixturePath = assertMDeliverableExists(
      'scripts/fixtures/sample-married-tools.json',
      'M4 migration sample fixture',
    )

    const out = execFileSync(
      process.execPath,
      [
        scriptPath,
        '--input-file',
        fixturePath,
        '--target-uid',
        'uid-solo-1',
        '--owner-email',
        'partner_a@example.com',
        '--dry-run',
      ],
      { cwd: resolveFromRoot('.'), encoding: 'utf8' },
    )
    expect(out).toContain('Migration DRY-RUN Report')
    expect(out).toMatch(/Validation\s+:\s+PASSED/)
    expect(out).toContain('pocket-main-uid-solo')
  })

  it('T1-MIG-02: migration handles legacy nilai vs value field mapping on pockets (M4)', async () => {
    assertMDeliverableExists('scripts/migrate-from-married-tools.mjs', 'M4 migration script')
    const fixture = JSON.parse(readTextFromRoot('scripts/fixtures/sample-married-tools.json'))
    const mod = await dynamicImportFromRoot<{
      transformMarriedToolsData: (data: unknown, opts: Record<string, unknown>) => {
        pockets: Array<{ name: string; initialBalance: number }>
      }
    }>('scripts/migrate-from-married-tools.mjs')

    const res = mod!.transformMarriedToolsData(fixture, {
      targetUid: 'uid-solo-1',
      ownerEmail: 'partner_a@example.com',
      mode: 'wallet',
    })
    const byName = Object.fromEntries(res.pockets.map((p) => [p.name, p.initialBalance]))
    expect(byName['Belanja Bulanan']).toBe(5_000_000) // nilai: 5000000
    expect(byName['Tabungan Gaji']).toBe(8_600_000) // legacy value: 8600000
    expect(byName['Dana Darurat']).toBe(0) // nilai: null
    expect(byName['Jajan & Kopi']).toBe(1_500_000) // nilai: "1500000"
  })

  it('T1-MIG-03: migration assigns orphan/missing pocketId to Dompet Utama (pocket-main-<uid8>) (M4)', async () => {
    assertMDeliverableExists('scripts/migrate-from-married-tools.mjs', 'M4 migration script')
    const fixture = JSON.parse(readTextFromRoot('scripts/fixtures/sample-married-tools.json'))
    const mod = await dynamicImportFromRoot<{
      transformMarriedToolsData: (data: unknown, opts: Record<string, unknown>) => {
        bootstrap: { mainPocket: { id: string; name: string } }
        transactions: Array<{ amount: number; pocketId: string }>
      }
    }>('scripts/migrate-from-married-tools.mjs')

    const res = mod!.transformMarriedToolsData(fixture, {
      targetUid: 'uid-solo-1234',
      ownerEmail: 'partner_a@example.com',
    })
    expect(res.bootstrap.mainPocket.id).toBe('pocket-main-uid-solo')
    expect(res.bootstrap.mainPocket.name).toBe('Dompet Utama')
    const byAmt = Object.fromEntries(res.transactions.map((t) => [t.amount, t]))
    expect(byAmt[149_000].pocketId).toBe('pocket-main-uid-solo') // pocketId: null
    expect(byAmt[250_000].pocketId).toBe('pocket-main-uid-solo') // pocketId: ""
    expect(byAmt[1_500_000].pocketId).toBe('pocket-main-uid-solo') // orphaned pocket-deleted-999
  })

  it('T1-MIG-04: migration maps expenseCategories -> cat.id and defaults missing type to expense (M4)', async () => {
    assertMDeliverableExists('scripts/migrate-from-married-tools.mjs', 'M4 migration script')
    const fixture = JSON.parse(readTextFromRoot('scripts/fixtures/sample-married-tools.json'))
    const mod = await dynamicImportFromRoot<{
      transformMarriedToolsData: (data: unknown, opts: Record<string, unknown>) => {
        mappings: { categories: Record<string, string> }
        categories: Array<{ id: string }>
        transactions: Array<{ amount: number; type: string; categoryId: string }>
      }
    }>('scripts/migrate-from-married-tools.mjs')

    const res = mod!.transformMarriedToolsData(fixture, {
      targetUid: 'uid-solo-1',
      ownerEmail: 'partner_a@example.com',
    })
    const mappedKopiId = res.mappings.categories['custom_kopi_susu_1720000100000']
    expect(mappedKopiId).toBeTruthy()
    expect(res.categories.some((c) => c.id === mappedKopiId)).toBe(true)
    const kopiTx = res.transactions.find((t) => t.amount === 75_000)!
    expect(kopiTx.categoryId).toBe(mappedKopiId)
    const missingTypeTx = res.transactions.find((t) => t.amount === 45_000)!
    expect(missingTypeTx.type).toBe('expense')
  })

  it('T1-MIG-05: Launch Kit docs exist and are non-empty (M5)', () => {
    const requiredDocs = [
      'docs/BRAND_PROPOSALS.md',
      'docs/FAQ_ONBOARDING.md',
      'docs/LAUNCH_KIT.md',
      'docs/DEPLOYMENT_GUIDE.md',
    ]
    for (const docPath of requiredDocs) {
      assertMDeliverableExists(docPath, `M5 Launch Kit doc (${docPath})`)
      const content = readTextFromRoot(docPath)
      expect(content.trim().length).toBeGreaterThan(200)
    }
  })
})

describe('Area 10: Read-Only Migration Dry-Run & Launch Readiness — Tier 2 (Boundary & Corner Cases)', () => {
  it('T2-MIG-01: migration CLI exits non-zero when --target-uid is missing and defaults safely to dry-run without --commit (M4)', () => {
    const scriptPath = assertMDeliverableExists(
      'scripts/migrate-from-married-tools.mjs',
      'M4 migration script',
    )

    let failedWithoutUid = false
    try {
      execFileSync(process.execPath, [scriptPath], {
        cwd: resolveFromRoot('.'),
        encoding: 'utf8',
        stdio: 'pipe',
      })
    } catch {
      failedWithoutUid = true
    }
    expect(failedWithoutUid).toBe(true)

    const fixturePath = assertMDeliverableExists(
      'scripts/fixtures/sample-married-tools.json',
      'M4 migration sample fixture',
    )
    const defaultDryRun = execFileSync(
      process.execPath,
      [
        scriptPath,
        '--input-file',
        fixturePath,
        '--target-uid',
        'uid-solo-1',
        '--owner-email',
        'partner_a@example.com',
      ],
      { cwd: resolveFromRoot('.'), encoding: 'utf8' },
    )
    expect(defaultDryRun).toContain('Migration DRY-RUN Report')
  })

  it('T2-MIG-02: migration skips legacy expenses with missing or non-positive amount (<= 0) (M4)', async () => {
    assertMDeliverableExists('scripts/migrate-from-married-tools.mjs', 'M4 migration script')
    const fixture = JSON.parse(readTextFromRoot('scripts/fixtures/sample-married-tools.json'))
    const mod = await dynamicImportFromRoot<{
      transformMarriedToolsData: (data: unknown, opts: Record<string, unknown>) => {
        summary: { skippedTransactions: number }
        transactions: Array<{ amount: number }>
      }
      validateMigratedBundle: (b: unknown) => { valid: boolean; errors: string[] }
    }>('scripts/migrate-from-married-tools.mjs')

    const res = mod!.transformMarriedToolsData(fixture, {
      targetUid: 'uid-solo-1',
      ownerEmail: 'partner_a@example.com',
    })
    expect(res.summary.skippedTransactions).toBe(2) // 0 and -5000 skipped
    expect(res.transactions.every((t) => t.amount > 0)).toBe(true)
    expect(mod!.validateMigratedBundle(res)).toEqual({ valid: true, errors: [] })
  })

  it('T2-MIG-03: migration preserves WIB date & monthKey (date[0:7] === monthKey) on UTC ISO input (M4)', async () => {
    assertMDeliverableExists('scripts/migrate-from-married-tools.mjs', 'M4 migration script')
    const fixture = JSON.parse(readTextFromRoot('scripts/fixtures/sample-married-tools.json'))
    const mod = await dynamicImportFromRoot<{
      transformMarriedToolsData: (data: unknown, opts: Record<string, unknown>) => {
        transactions: Array<{ amount: number; date: string; monthKey: string }>
      }
    }>('scripts/migrate-from-married-tools.mjs')

    const res = mod!.transformMarriedToolsData(fixture, {
      targetUid: 'uid-solo-1',
      ownerEmail: 'partner_a@example.com',
    })
    // Fixture exp-1720100005000 has date '2026-07-05T20:00:00Z' -> '2026-07-06' in WIB (+7h)
    const wibTx = res.transactions.find((t) => t.amount === 250_000)!
    expect(wibTx.date).toBe('2026-07-06')
    expect(wibTx.monthKey).toBe('2026-07')
    expect(res.transactions.every((t) => t.date.slice(0, 7) === t.monthKey)).toBe(true)
  })

  it('T2-MIG-04: migration falls back unmapped legacy categories to lainnya and preserves ownerUid/readableUids (M4)', async () => {
    assertMDeliverableExists('scripts/migrate-from-married-tools.mjs', 'M4 migration script')
    const fixture = JSON.parse(readTextFromRoot('scripts/fixtures/sample-married-tools.json'))
    const mod = await dynamicImportFromRoot<{
      transformMarriedToolsData: (data: unknown, opts: Record<string, unknown>) => {
        categories: Array<{ ownerUid: string; isCustom: boolean; readableUids: string[] }>
        transactions: Array<{ amount: number; categoryId: string }>
      }
    }>('scripts/migrate-from-married-tools.mjs')

    const res = mod!.transformMarriedToolsData(fixture, {
      targetUid: 'uid-solo-1',
      ownerEmail: 'partner_a@example.com',
    })
    const unknownCatTx = res.transactions.find((t) => t.amount === 60_000)!
    expect(unknownCatTx.categoryId).toBe('lainnya')
    for (const c of res.categories) {
      expect(c.ownerUid).toBe('uid-solo-1')
      expect(c.isCustom).toBe(true)
      expect(c.readableUids).toEqual(['uid-solo-1'])
    }
  })

  it('T2-MIG-05: migration script is strictly read-only against married-tools-kita and never references marriage-prep-app (M4)', () => {
    assertMDeliverableExists('scripts/migrate-from-married-tools.mjs', 'M4 migration script')
    const scriptSrc = readTextFromRoot('scripts/migrate-from-married-tools.mjs')
    expect(scriptSrc).not.toContain('marriage-prep-app')
    expect(scriptSrc).toContain('married-tools-kita')
    expect(scriptSrc).toContain('Refusing --commit when --input-file is used')
  })
})
