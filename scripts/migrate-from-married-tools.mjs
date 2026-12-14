#!/usr/bin/env node
/**
 * One-time, strictly read-only migration CLI from `married-tools-kita`
 * (`workspaces/couple-shared/{pockets,expenses,expenseCategories}`)
 * into an `expense-saas-kita` user (`users`, `pockets`, `categories`, `transactions`).
 *
 * Safe by default: runs in `--dry-run` mode unless BOTH `--commit` and
 * `--confirm-uid <uid>` (strictly equal to `--target-uid`) are provided,
 * and never allows `--commit` together with `--input-file`.
 */

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { pathToFileURL } from 'node:url'

export const SOURCE_WORKSPACE_COLLECTION = 'workspaces'
export const SOURCE_WORKSPACE_DOC_ID = 'couple-shared'
export const DEFAULT_SOURCE_PROJECT_ID = 'married-tools-kita'
export const DEFAULT_TARGET_PROJECT_ID = 'expense-saas-kita'
export const DETERMINISTIC_EPOCH = 1704067200000 // 2024-01-01T00:00:00Z
export const BATCH_OP_LIMIT = 450

export const ALL_DEFAULT_CATEGORY_IDS = new Set([
  'makan',
  'transport',
  'belanja',
  'tagihan',
  'kesehatan',
  'rumah',
  'hiburan',
  'gaji',
  'bonus',
  'freelance',
  'investasi',
  'hadiah',
  'lainnya',
])

export const LEGACY_DEFAULT_CATEGORIES = {
  pakaian: {
    label: 'Pakaian',
    labelId: 'Pakaian',
    labelEn: 'Clothing',
    emoji: '👔',
    color: '#B06EB0',
  },
  pernikahan: {
    label: 'Pernikahan',
    labelId: 'Pernikahan',
    labelEn: 'Wedding',
    emoji: '💍',
    color: '#D4516A',
  },
}

const DATE_RE = /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/
const MONTH_KEY_RE = /^[0-9]{4}-(0[1-9]|1[0-2])$/

/**
 * Lightweight built-in `.env` loader (does not overwrite existing process.env keys).
 */
export function loadDotEnv(envPath = resolve(process.cwd(), '.env')) {
  if (!existsSync(envPath)) return {}
  const loaded = {}
  const raw = readFileSync(envPath, 'utf8')
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx <= 0) continue
    const key = trimmed.slice(0, eqIdx).trim()
    let val = trimmed.slice(eqIdx + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    if (!(key in process.env)) {
      process.env[key] = val
    }
    loaded[key] = val
  }
  return loaded
}

export function getHelpText() {
  return `Usage: node scripts/migrate-from-married-tools.mjs [options]

Required:
  --target-uid <uid>                 Target Firebase UID in expense-saas-kita

Source Input (pick one; strictly read-only):
  --input-file <path>                Offline JSON export ({ pockets, expenses, expenseCategories })
  --source-service-account <path>    Source Firebase Admin service account JSON path
  (or env SOURCE_GOOGLE_APPLICATION_CREDENTIALS / SOURCE_SERVICE_ACCOUNT_JSON)
  (or Client SDK via SOURCE_FIREBASE_* + SOURCE_FB_EMAIL / SOURCE_FB_PASSWORD)
  --source-project-id <id>           Source project ID (default: married-tools-kita)
  --source-api-key <key>             Source Web API key (overrides SOURCE_FIREBASE_API_KEY)

Filtering & Transformation:
  --owner-email <email>              Case-insensitive filter on pockets & expenses ownerEmail
  --target-name <name>               Display name for createdByName & user profile
  --mode <wallet|budget>             Pocket nilai/value mapping mode (default: wallet)
  --initial-balance-from-budget      In budget mode, also set initialBalance = numericNilai
  --legacy-cat-policy <custom|lainnya>
                                     How to handle 'pakaian'/'pernikahan' if not in expenseCategories
                                     (default: custom)

Safety & Output:
  --dry-run                          Preview migration without writing (default: true)
  --commit                           Write to target expense-saas-kita Firestore
  --confirm-uid <uid>                Required with --commit; must exactly match --target-uid
  --target-service-account <path>    Target Firebase Admin service account JSON path
  --out-report <path>                Write full JSON preview/report to file
  --help, -h                         Show this help message
`
}

const VALUE_FLAGS = new Set([
  'input-file',
  'target-uid',
  'owner-email',
  'target-name',
  'mode',
  'legacy-cat-policy',
  'confirm-uid',
  'out-report',
  'source-service-account',
  'target-service-account',
  'source-project-id',
  'source-api-key',
])

const BOOLEAN_FLAGS = new Set([
  'dry-run',
  'commit',
  'initial-balance-from-budget',
  'help',
])

export function parseCliArgs(argv) {
  const opts = {
    inputFile: null,
    targetUid: null,
    ownerEmail: null,
    targetName: null,
    mode: 'wallet',
    initialBalanceFromBudget: false,
    legacyCatPolicy: 'custom',
    dryRun: true,
    explicitDryRun: false,
    explicitDryRunVal: false,
    commit: false,
    confirmUid: null,
    outReport: null,
    sourceServiceAccount: null,
    targetServiceAccount: null,
    sourceProjectId: null,
    sourceApiKey: null,
    help: false,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '-h' || token === '--help') {
      opts.help = true
      continue
    }
    if (!token.startsWith('--')) {
      throw new Error(`Unexpected positional argument: ${token}`)
    }

    const eqIdx = token.indexOf('=')
    const rawFlag = eqIdx >= 0 ? token.slice(2, eqIdx) : token.slice(2)
    let inlineVal = eqIdx >= 0 ? token.slice(eqIdx + 1) : null

    if (BOOLEAN_FLAGS.has(rawFlag)) {
      if (inlineVal !== null && inlineVal !== 'true' && inlineVal !== 'false') {
        throw new Error(`Invalid boolean value for --${rawFlag}: ${inlineVal}`)
      }
      const boolVal = inlineVal === null ? true : inlineVal === 'true'
      if (rawFlag === 'dry-run') {
        opts.dryRun = boolVal
        opts.explicitDryRun = true
        opts.explicitDryRunVal = boolVal
      } else if (rawFlag === 'commit') {
        opts.commit = boolVal
        if (boolVal) opts.dryRun = false
      } else if (rawFlag === 'initial-balance-from-budget') {
        opts.initialBalanceFromBudget = boolVal
      } else if (rawFlag === 'help') {
        opts.help = boolVal
      }
      continue
    }

    if (!VALUE_FLAGS.has(rawFlag)) {
      throw new Error(`Unknown CLI flag: --${rawFlag}`)
    }

    if (inlineVal === null) {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for --${rawFlag}`)
      }
      inlineVal = argv[++i]
    }

    switch (rawFlag) {
      case 'input-file':
        opts.inputFile = inlineVal
        break
      case 'target-uid':
        opts.targetUid = inlineVal
        break
      case 'owner-email':
        opts.ownerEmail = inlineVal
        break
      case 'target-name':
        opts.targetName = inlineVal
        break
      case 'mode':
        opts.mode = inlineVal
        break
      case 'legacy-cat-policy':
        opts.legacyCatPolicy = inlineVal
        break
      case 'confirm-uid':
        opts.confirmUid = inlineVal
        break
      case 'out-report':
        opts.outReport = inlineVal
        break
      case 'source-service-account':
        opts.sourceServiceAccount = inlineVal
        break
      case 'target-service-account':
        opts.targetServiceAccount = inlineVal
        break
      case 'source-project-id':
        opts.sourceProjectId = inlineVal
        break
      case 'source-api-key':
        opts.sourceApiKey = inlineVal
        break
    }
  }

  if (opts.help) return opts

  if (!opts.targetUid || !opts.targetUid.trim()) {
    throw new Error('--target-uid is required')
  }
  opts.targetUid = opts.targetUid.trim()
  if (!isValidFirestoreDocId(opts.targetUid, 128)) {
    throw new Error(
      `Invalid --target-uid "${opts.targetUid}": must be 1..128 well-formed chars, cannot contain "/" or be "." / ".."`,
    )
  }

  if (opts.mode !== 'wallet' && opts.mode !== 'budget') {
    throw new Error(`Invalid --mode "${opts.mode}". Expected "wallet" or "budget".`)
  }
  if (opts.legacyCatPolicy !== 'custom' && opts.legacyCatPolicy !== 'lainnya') {
    throw new Error(
      `Invalid --legacy-cat-policy "${opts.legacyCatPolicy}". Expected "custom" or "lainnya".`,
    )
  }

  if (opts.explicitDryRun && opts.explicitDryRunVal && opts.commit) {
    throw new Error('Cannot specify both --dry-run and --commit')
  }

  if (opts.commit) {
    if (opts.inputFile) {
      throw new Error('Refusing --commit when --input-file is used (fixtures cannot be committed to live Firestore)')
    }
    if (!opts.confirmUid) {
      throw new Error('--commit requires --confirm-uid <uid> matching --target-uid')
    }
    if (opts.confirmUid.trim() !== opts.targetUid) {
      throw new Error(
        `--confirm-uid ("${opts.confirmUid}") does not match --target-uid ("${opts.targetUid}")`,
      )
    }
  }

  return opts
}

function sha256Short(input, len = 8) {
  return createHash('sha256').update(String(input)).digest('hex').slice(0, len)
}

/**
 * Generates a deterministic, UID-scoped, rules-safe document ID bounded to `maxLen`.
 */
export function makeScopedDocId(prefix, targetUid, rawId, maxLen = 128) {
  const uid8 = targetUid.slice(0, 8).replace(/[^a-zA-Z0-9_-]/g, '_') || 'user'
  const rawStr = String(rawId ?? '').trim()
  const sanitized = rawStr
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const basePrefix = `${prefix}-${uid8}-`
  const needsHash = !sanitized || sanitized !== rawStr || basePrefix.length + sanitized.length > maxLen

  if (!needsHash) {
    return `${basePrefix}${sanitized}`
  }

  const hash = sha256Short(rawStr || 'empty', 8)
  const suffix = `-${hash}`
  const availableSlugLen = Math.max(0, maxLen - basePrefix.length - suffix.length)
  const slugPart = (sanitized || 'item').slice(0, availableSlugLen).replace(/-+$/g, '')
  const id = `${basePrefix}${slugPart || 'x'}${suffix}`
  return id.slice(0, maxLen)
}

export function getMainPocketId(targetUid) {
  const uid8 =
    String(targetUid ?? '')
      .slice(0, 8)
      .replace(/[^a-zA-Z0-9_-]/g, '_') || 'user'
  return `pocket-main-${uid8}`
}

const LONE_SURROGATE_TEST_RE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
const LONE_SURROGATE_GLOBAL_RE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

export function isWellFormedString(val) {
  if (typeof val !== 'string') return false
  if (typeof val.isWellFormed === 'function') return val.isWellFormed()
  return !LONE_SURROGATE_TEST_RE.test(val)
}

export function toWellFormedString(val) {
  const str = String(val)
  if (typeof str.toWellFormed === 'function') return str.toWellFormed()
  return str.replace(LONE_SURROGATE_GLOBAL_RE, '\uFFFD')
}

export function codePointLength(str) {
  return Array.from(String(str)).length
}

export function truncateCodePoints(str, maxLen) {
  const wellFormed = toWellFormedString(str)
  const chars = Array.from(wellFormed)
  if (chars.length <= maxLen) return wellFormed
  return chars.slice(0, maxLen).join('')
}

export function parseStrictNumber(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return null
    const num = Number(trimmed)
    return Number.isFinite(num) ? num : null
  }
  return null
}

/**
 * Extracts a positive finite epoch ms timestamp from a variety of Firestore/JS inputs.
 */
export function parseTimestampMs(raw) {
  if (raw === null || raw === undefined || raw === '') return null
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : null
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return null
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed)
      return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null
    }
    const parsed = Date.parse(trimmed)
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null
  }
  if (typeof raw === 'object') {
    if (typeof raw.toMillis === 'function') {
      try {
        const ms = raw.toMillis()
        return typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? Math.trunc(ms) : null
      } catch {
        return null
      }
    }
    if (typeof raw.toDate === 'function') {
      try {
        const dt = raw.toDate()
        if (!(dt instanceof Date)) return null
        const ms = dt.getTime()
        return Number.isFinite(ms) && ms > 0 ? Math.trunc(ms) : null
      } catch {
        return null
      }
    }
    const seconds = raw.seconds ?? raw._seconds
    const nanos = raw.nanoseconds ?? raw._nanoseconds ?? 0
    if (typeof seconds === 'number' && Number.isFinite(seconds)) {
      const ms = Math.trunc(seconds * 1000 + (Number(nanos) || 0) / 1e6)
      return Number.isFinite(ms) && ms > 0 ? ms : null
    }
  }
  return null
}

const WIB_OFFSET_MS = 7 * 3600 * 1000
const MAX_JS_DATE_MS = 8.64e15

/**
 * Formats epoch ms to WIB (Asia/Jakarta, UTC+7) YYYY-MM-DD without OS timezone dependence.
 * Returns null if `ms` is outside valid JS Date / 4-digit year bounds.
 */
export function formatEpochToWibDate(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null
  const shifted = ms + WIB_OFFSET_MS
  if (shifted < -MAX_JS_DATE_MS || shifted > MAX_JS_DATE_MS) return null
  try {
    const wibDate = new Date(shifted)
    if (Number.isNaN(wibDate.getTime())) return null
    const iso = wibDate.toISOString()
    if (iso.startsWith('+') || iso.startsWith('-')) return null
    return iso.slice(0, 10)
  } catch {
    return null
  }
}

function isValidCalendarYmd(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_RE.test(dateStr)) return false
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/**
 * Resolves transaction `date` (YYYY-MM-DD, WIB-safe) and deterministic `createdAt` (> 0).
 */
export function resolveTxDateAndCreatedAt(rawDate, rawTimestamp, rawCreatedAt) {
  let date = null
  let dateSource = 'date'

  if (typeof rawDate === 'string') {
    const trimmed = rawDate.trim()
    if (isValidCalendarYmd(trimmed)) {
      date = trimmed
    } else if (trimmed.length > 10 || trimmed.includes('T')) {
      const ymdPrefixMatch = /^(\d{4}-\d{2}-\d{2})(?:[T\s]|$)/.exec(trimmed)
      const hasValidYmdPrefix = !ymdPrefixMatch || isValidCalendarYmd(ymdPrefixMatch[1])
      if (hasValidYmdPrefix) {
        const parsedMs = Date.parse(trimmed)
        if (Number.isFinite(parsedMs) && parsedMs > 0) {
          const wib = formatEpochToWibDate(parsedMs)
          if (wib && isValidCalendarYmd(wib)) {
            date = wib
            dateSource = 'iso_date_wib'
          }
        }
      }
    }
  }

  const tsMs = parseTimestampMs(rawTimestamp) ?? parseTimestampMs(rawCreatedAt)

  if (!date && tsMs !== null) {
    const wib = formatEpochToWibDate(tsMs)
    if (wib && isValidCalendarYmd(wib)) {
      date = wib
      dateSource = 'timestamp_wib'
    }
  }

  if (!date) {
    return { date: null, monthKey: null, createdAt: null, dateSource: 'unrecoverable' }
  }

  const fallbackCreatedAt = Date.parse(`${date}T12:00:00+07:00`)
  const createdAt =
    tsMs ?? (Number.isFinite(fallbackCreatedAt) && fallbackCreatedAt > 0 ? fallbackCreatedAt : DETERMINISTIC_EPOCH)

  return {
    date,
    monthKey: date.slice(0, 7),
    createdAt,
    dateSource,
  }
}

function coercePocketNumericValue(pocket, warnings) {
  const rawId = pocket.id ?? pocket._docId ?? pocket.name ?? 'unknown'
  const rawVal =
    pocket.nilai !== undefined && pocket.nilai !== null ? pocket.nilai : pocket.value

  if (
    rawVal === undefined ||
    rawVal === null ||
    (typeof rawVal === 'string' && rawVal.trim() === '')
  ) {
    return 0
  }

  const num = parseStrictNumber(rawVal)
  if (num === null) {
    warnings.push(`Pocket "${rawId}" has non-numeric nilai/value (${JSON.stringify(rawVal)}); clamped to 0.`)
    return 0
  }
  if (num < 0) {
    warnings.push(`Pocket "${rawId}" has negative nilai/value (${num}); clamped to 0.`)
    return 0
  }
  return num
}

function normalizeDisplayName(targetName, ownerEmail) {
  if (targetName && String(targetName).trim()) {
    return truncateCodePoints(String(targetName).trim(), 80)
  }
  if (ownerEmail && String(ownerEmail).includes('@')) {
    const local = String(ownerEmail).trim().split('@')[0]
    if (local) return truncateCodePoints(local, 80)
  }
  return 'Migrated'
}

function resolveCatCreatedAt(cat) {
  const explicit = parseTimestampMs(cat.createdAt) ?? parseTimestampMs(cat.timestamp)
  if (explicit) return explicit
  const rawId = String(cat.id ?? cat._docId ?? cat.value ?? '')
  const match = rawId.match(/(\d{10,13})/)
  if (match) {
    const n = Number(match[1])
    if (match[1].length === 10 && n > 0) return n * 1000
    if (n > 0) return n
  }
  return DETERMINISTIC_EPOCH
}

/**
 * Pure transformation function: converts source `{ pockets, expenses, expenseCategories }`
 * into rules-compliant target `{ meta, summary, warnings, mappings, bootstrap, pockets, categories, transactions }`.
 */
export function transformMarriedToolsData(sourceData, options) {
  const {
    targetUid,
    ownerEmail = null,
    targetName = null,
    mode = 'wallet',
    initialBalanceFromBudget = false,
    legacyCatPolicy = 'custom',
  } = options

  if (!targetUid || typeof targetUid !== 'string' || !targetUid.trim()) {
    throw new Error('targetUid is required for transformation')
  }

  const rawPockets = Array.isArray(sourceData?.pockets) ? sourceData.pockets : []
  const rawExpenses = Array.isArray(sourceData?.expenses) ? sourceData.expenses : []
  const rawCategories = Array.isArray(sourceData?.expenseCategories)
    ? sourceData.expenseCategories
    : []

  const normOwnerEmail = ownerEmail ? ownerEmail.trim().toLowerCase() : null
  const resolvedName = normalizeDisplayName(targetName, ownerEmail)
  const mainPocketId = getMainPocketId(targetUid)
  const warnings = []

  const stats = {
    sourcePockets: rawPockets.length,
    sourceExpenses: rawExpenses.length,
    sourceCategories: rawCategories.length,
    filteredOutPockets: 0,
    filteredOutExpenses: 0,
    migratedPockets: 0,
    migratedCategories: 0,
    migratedTransactions: 0,
    skippedTransactions: 0,
    nullOrEmptyPocketRemaps: 0,
    orphanedPocketRemaps: 0,
    crossOwnerPocketRemaps: 0,
    legacyCategoryAutoCreated: 0,
    unknownCategoryFallbacks: 0,
    missingTypeDefaultedToExpense: 0,
    dateFallbackToWibTimestamp: 0,
    noteTruncations: 0,
  }

  // Track all source pocket IDs before ownerEmail filtering so we can distinguish
  // cross-owner pocket remaps vs truly orphaned/deleted pocketIds.
  const allSourcePocketIds = new Set()
  for (const p of rawPockets) {
    if (p.id) allSourcePocketIds.add(String(p.id))
    if (p._docId) allSourcePocketIds.add(String(p._docId))
  }

  // 1. Transform Pockets
  const pocketIdMap = new Map()
  const migratedPockets = []
  const usedPocketIds = new Set([mainPocketId])

  for (let idx = 0; idx < rawPockets.length; idx += 1) {
    const p = rawPockets[idx]
    const rawOwner = String(p.ownerEmail ?? '').trim().toLowerCase()
    if (normOwnerEmail && rawOwner !== normOwnerEmail) {
      stats.filteredOutPockets += 1
      continue
    }

    const sourceId = String(p.id || p._docId || `pocket-${idx}`).trim()
    let targetId = makeScopedDocId('mig-pkt', targetUid, sourceId, 128)
    let salt = 0
    while (usedPocketIds.has(targetId)) {
      salt += 1
      targetId = makeScopedDocId('mig-pkt', targetUid, `${sourceId}-${salt}`, 128)
    }
    usedPocketIds.add(targetId)

    if (p.id) pocketIdMap.set(String(p.id), targetId)
    if (p._docId) pocketIdMap.set(String(p._docId), targetId)

    const numericNilai = coercePocketNumericValue(p, warnings)
    const rawName = String(p.name ?? '').trim()
    if (!rawName) {
      warnings.push(`Pocket "${sourceId}" has empty name; defaulted to "Pocket".`)
    } else if (codePointLength(rawName) > 60) {
      warnings.push(`Pocket "${sourceId}" name exceeded 60 chars; truncated.`)
    }

    const color = truncateCodePoints(String(p.color ?? '').trim(), 20) || '#7AAF8E'
    const icon = truncateCodePoints(String(p.icon ?? '').trim(), 16) || '👛'
    const createdAt = parseTimestampMs(p.createdAt) ?? DETERMINISTIC_EPOCH

    const initialBalance =
      mode === 'wallet'
        ? numericNilai
        : initialBalanceFromBudget
          ? numericNilai
          : 0
    const monthlyBudget = mode === 'budget' && numericNilai > 0 ? numericNilai : null

    const targetPocket = {
      id: targetId,
      ownerUid: targetUid,
      coupleId: null,
      name: truncateCodePoints(rawName || 'Pocket', 60),
      color,
      icon,
      mode,
      visibility: 'private',
      initialBalance,
      monthlyBudget,
      targetAmount: null,
      archived: false,
      readableUids: [targetUid],
      writableUids: [targetUid],
      createdAt,
    }

    migratedPockets.push(targetPocket)
    stats.migratedPockets += 1
  }

  // 2. Transform Custom Categories from `expenseCategories`
  const migratedCategories = []
  const usedCategoryIds = new Set(ALL_DEFAULT_CATEGORY_IDS)
  const catByValue = new Map()
  const catById = new Map()
  const categoryMappings = {}

  for (let idx = 0; idx < rawCategories.length; idx += 1) {
    const c = rawCategories[idx]
    const lookupValue = c.value ? String(c.value).trim() : null
    const lookupId = c.id ? String(c.id).trim() : c._docId ? String(c._docId).trim() : null
    const slugSeed = lookupValue || lookupId || `cat-${idx}`

    if (lookupValue && ALL_DEFAULT_CATEGORY_IDS.has(lookupValue)) {
      catByValue.set(lookupValue, lookupValue)
      if (lookupId) catById.set(lookupId, lookupValue)
      categoryMappings[lookupValue] = lookupValue
      continue
    }

    // Deduplicate if same value already processed, or if value is absent and same id already processed
    if (lookupValue && catByValue.has(lookupValue)) {
      warnings.push(`Duplicate expenseCategory value "${lookupValue}" skipped.`)
      continue
    }
    if (!lookupValue && lookupId && catById.has(lookupId)) {
      warnings.push(`Duplicate expenseCategory id "${lookupId}" skipped.`)
      continue
    }

    let targetCatId = makeScopedDocId('mig-cat', targetUid, slugSeed, 50)
    let salt = 0
    while (usedCategoryIds.has(targetCatId)) {
      salt += 1
      targetCatId = makeScopedDocId('mig-cat', targetUid, `${slugSeed}-${salt}`, 50)
    }
    usedCategoryIds.add(targetCatId)

    const rawLabel = String(c.label ?? '').trim() || slugSeed
    const label = truncateCodePoints(rawLabel, 50)
    if (codePointLength(rawLabel) > 50) {
      warnings.push(`Category "${slugSeed}" label exceeded 50 chars; truncated.`)
    }

    const emoji = truncateCodePoints(String(c.emoji ?? '').trim(), 16) || '🏷️'
    const color = truncateCodePoints(String(c.color ?? '').trim(), 20) || '#9B8EC4'
    const createdAt = resolveCatCreatedAt(c)

    const targetCat = {
      id: targetCatId,
      ownerUid: targetUid,
      coupleId: null,
      label,
      labelId: label,
      labelEn: label,
      emoji,
      color,
      isCustom: true,
      readableUids: [targetUid],
      createdAt,
    }

    migratedCategories.push(targetCat)
    stats.migratedCategories += 1

    if (lookupValue) {
      catByValue.set(lookupValue, targetCatId)
      categoryMappings[lookupValue] = targetCatId
    }
    if (lookupId) {
      if (!catById.has(lookupId)) catById.set(lookupId, targetCatId)
      if (!lookupValue) categoryMappings[lookupId] = targetCatId
    }
  }

  const emittedLegacyCatIds = new Map()
  function resolveCategoryId(rawCategory, expenseRef) {
    const slug = String(rawCategory ?? '').trim()
    if (!slug) {
      stats.unknownCategoryFallbacks += 1
      warnings.push(`Expense "${expenseRef}" has empty category; mapped to "lainnya".`)
      categoryMappings[''] = 'lainnya'
      return 'lainnya'
    }

    // 1. Check custom expenseCategories by value first (so custom_* values resolve accurately)
    if (catByValue.has(slug)) return catByValue.get(slug)

    // 2. Check target default categories before catById so built-in slugs cannot be hijacked by cat.id
    if (ALL_DEFAULT_CATEGORY_IDS.has(slug)) {
      categoryMappings[slug] = slug
      return slug
    }

    // 3. Check custom expenseCategories by id
    if (catById.has(slug)) return catById.get(slug)

    // 3. Check legacy defaults ('pakaian', 'pernikahan')
    if (slug in LEGACY_DEFAULT_CATEGORIES) {
      if (legacyCatPolicy === 'lainnya') {
        categoryMappings[slug] = 'lainnya'
        return 'lainnya'
      }
      if (emittedLegacyCatIds.has(slug)) {
        return emittedLegacyCatIds.get(slug)
      }
      const def = LEGACY_DEFAULT_CATEGORIES[slug]
      let targetCatId = makeScopedDocId('mig-cat', targetUid, slug, 50)
      let salt = 0
      while (usedCategoryIds.has(targetCatId)) {
        salt += 1
        targetCatId = makeScopedDocId('mig-cat', targetUid, `${slug}-${salt}`, 50)
      }
      usedCategoryIds.add(targetCatId)

      migratedCategories.push({
        id: targetCatId,
        ownerUid: targetUid,
        coupleId: null,
        label: def.label,
        labelId: def.labelId,
        labelEn: def.labelEn,
        emoji: def.emoji,
        color: def.color,
        isCustom: true,
        readableUids: [targetUid],
        createdAt: DETERMINISTIC_EPOCH,
      })
      stats.migratedCategories += 1
      stats.legacyCategoryAutoCreated += 1
      emittedLegacyCatIds.set(slug, targetCatId)
      categoryMappings[slug] = targetCatId
      return targetCatId
    }

    // 4. Unknown category fallback
    stats.unknownCategoryFallbacks += 1
    warnings.push(`Expense "${expenseRef}" has unknown category "${slug}"; mapped to "lainnya".`)
    categoryMappings[slug] = 'lainnya'
    return 'lainnya'
  }

  // 3. Transform Expenses -> Transactions
  const migratedTransactions = []
  const usedTxIds = new Set()
  const pocketRemaps = []

  for (let idx = 0; idx < rawExpenses.length; idx += 1) {
    const e = rawExpenses[idx]
    const rawOwner = String(e.ownerEmail ?? '').trim().toLowerCase()
    if (normOwnerEmail && rawOwner !== normOwnerEmail) {
      stats.filteredOutExpenses += 1
      continue
    }

    const sourceId = String(e.id || e._docId || `exp-${idx}`).trim()

    // Validate amount > 0 (reject booleans, arrays, objects, NaN, Infinity)
    const rawAmount = e.amount
    const amount = parseStrictNumber(rawAmount)
    if (amount === null || amount <= 0) {
      stats.skippedTransactions += 1
      warnings.push(
        `Skipped expense "${sourceId}": invalid or non-positive amount (${JSON.stringify(rawAmount)}).`,
      )
      continue
    }

    // Resolve date & createdAt
    const { date, monthKey, createdAt, dateSource } = resolveTxDateAndCreatedAt(
      e.date,
      e.timestamp,
      e.createdAt,
    )
    if (!date || !monthKey || !createdAt) {
      stats.skippedTransactions += 1
      warnings.push(`Skipped expense "${sourceId}": unrecoverable date/timestamp.`)
      continue
    }
    if (dateSource === 'timestamp_wib' || dateSource === 'iso_date_wib') {
      stats.dateFallbackToWibTimestamp += 1
      warnings.push(
        `Expense "${sourceId}" date normalized via WIB conversion (${dateSource} -> ${date}).`,
      )
    }

    // Resolve type ('income' if 'income', else 'expense')
    let type = 'expense'
    if (e.type === 'income') {
      type = 'income'
    } else if (e.type === undefined || e.type === null || e.type === '') {
      stats.missingTypeDefaultedToExpense += 1
    } else if (e.type !== 'expense') {
      warnings.push(
        `Expense "${sourceId}" had unexpected type "${String(e.type)}"; coerced to "expense".`,
      )
    }

    // Resolve pocketId
    const rawPocketId = e.pocketId !== undefined && e.pocketId !== null ? String(e.pocketId).trim() : ''
    let targetPocketId
    if (!rawPocketId) {
      targetPocketId = mainPocketId
      stats.nullOrEmptyPocketRemaps += 1
      pocketRemaps.push({ expenseId: sourceId, fromPocketId: e.pocketId ?? null, toPocketId: mainPocketId, reason: 'null_or_empty' })
    } else if (pocketIdMap.has(rawPocketId)) {
      targetPocketId = pocketIdMap.get(rawPocketId)
    } else if (allSourcePocketIds.has(rawPocketId)) {
      targetPocketId = mainPocketId
      stats.crossOwnerPocketRemaps += 1
      pocketRemaps.push({ expenseId: sourceId, fromPocketId: rawPocketId, toPocketId: mainPocketId, reason: 'cross_owner_filtered' })
      warnings.push(
        `Expense "${sourceId}" referenced filtered cross-owner pocket "${rawPocketId}"; remapped to "${mainPocketId}".`,
      )
    } else {
      targetPocketId = mainPocketId
      stats.orphanedPocketRemaps += 1
      pocketRemaps.push({ expenseId: sourceId, fromPocketId: rawPocketId, toPocketId: mainPocketId, reason: 'orphaned' })
      warnings.push(
        `Expense "${sourceId}" referenced orphaned pocket "${rawPocketId}"; remapped to "${mainPocketId}".`,
      )
    }

    const categoryId = resolveCategoryId(e.category, sourceId)

    const trimmedNote = String(e.note ?? '').trim()
    if (codePointLength(trimmedNote) > 300) {
      stats.noteTruncations += 1
      warnings.push(`Expense "${sourceId}" note exceeded 300 chars; truncated.`)
    }
    const note = truncateCodePoints(trimmedNote, 300)

    let targetTxId = makeScopedDocId('mig-exp', targetUid, sourceId, 128)
    let salt = 0
    while (usedTxIds.has(targetTxId)) {
      salt += 1
      targetTxId = makeScopedDocId('mig-exp', targetUid, `${sourceId}-${salt}`, 128)
    }
    usedTxIds.add(targetTxId)

    migratedTransactions.push({
      id: targetTxId,
      pocketId: targetPocketId,
      type,
      amount,
      categoryId,
      note,
      date,
      monthKey,
      createdByUid: targetUid,
      createdByName: resolvedName,
      readableUids: [targetUid],
      writableUids: [targetUid],
      createdAt,
    })
    stats.migratedTransactions += 1
  }

  const bootstrap = {
    userDoc: {
      uid: targetUid,
      profile: {
        displayName: resolvedName,
        email: ownerEmail ? truncateCodePoints(ownerEmail.trim(), 160) : '',
        photoURL: null,
        locale: 'id',
        currency: 'IDR',
        createdAt: DETERMINISTIC_EPOCH,
      },
      settings: {
        lastUsedPocketId: mainPocketId,
        hideAmounts: false,
      },
    },
    mainPocket: {
      id: mainPocketId,
      ownerUid: targetUid,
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
      readableUids: [targetUid],
      writableUids: [targetUid],
      createdAt: DETERMINISTIC_EPOCH,
    },
  }

  const pocketMappings = Object.fromEntries(pocketIdMap.entries())

  return {
    meta: {
      targetUid,
      ownerEmail: ownerEmail || null,
      targetName: resolvedName,
      mode,
      initialBalanceFromBudget,
      legacyCatPolicy,
      mainPocketId,
    },
    summary: stats,
    warnings,
    mappings: {
      pockets: pocketMappings,
      categories: categoryMappings,
      pocketRemaps,
    },
    bootstrap,
    pockets: migratedPockets,
    categories: migratedCategories,
    transactions: migratedTransactions,
  }
}

function isNonEmptyBoundedString(val, maxLen) {
  if (!isWellFormedString(val)) return false
  const len = codePointLength(val)
  return len >= 1 && len <= maxLen
}

function isBoundedString(val, maxLen) {
  if (!isWellFormedString(val)) return false
  return codePointLength(val) <= maxLen
}

function isValidFirestoreDocId(val, maxLen = 128) {
  if (!isNonEmptyBoundedString(val, maxLen)) return false
  if (val.includes('/')) return false
  if (val === '.' || val === '..') return false
  return true
}

function isValidUidList(val) {
  return (
    Array.isArray(val) &&
    val.length >= 1 &&
    val.length <= 2 &&
    val.every((item) => isNonEmptyBoundedString(item, 128))
  )
}

function validateAllowedAndRequiredKeys(obj, required, allowed, label, errors) {
  const keys = Object.keys(obj)
  for (const req of required) {
    if (!(req in obj)) {
      errors.push(`${label}: missing required field "${req}"`)
    }
  }
  const allowedSet = new Set(allowed)
  for (const key of keys) {
    if (!allowedSet.has(key)) {
      errors.push(`${label}: disallowed extra field "${key}"`)
    }
  }
}

/**
 * Validates a migrated bundle against all constraints enforced by `firestore.rules`.
 */
export function validateMigratedBundle(bundle) {
  const errors = []

  if (!bundle || typeof bundle !== 'object') {
    return { valid: false, errors: ['Bundle must be an object'] }
  }

  // 1. Validate bootstrap.userDoc if present
  const userDoc = bundle.bootstrap?.userDoc
  if (userDoc) {
    const lbl = `users/${userDoc.uid ?? '?'}`
    if ('billing' in userDoc) errors.push(`${lbl}: "billing" forbidden on client create`)
    if ('couple' in userDoc) errors.push(`${lbl}: "couple" forbidden on client create`)
    validateAllowedAndRequiredKeys(
      userDoc,
      ['uid', 'profile', 'settings'],
      ['uid', 'profile', 'settings'],
      lbl,
      errors,
    )
    if (!isValidFirestoreDocId(userDoc.uid, 128)) {
      errors.push(`${lbl}: invalid uid`)
    }
    const p = userDoc.profile
    if (!p || typeof p !== 'object') {
      errors.push(`${lbl}: missing profile object`)
    } else {
      validateAllowedAndRequiredKeys(
        p,
        ['displayName', 'email', 'locale', 'currency', 'createdAt'],
        ['displayName', 'email', 'photoURL', 'locale', 'currency', 'createdAt'],
        `${lbl}.profile`,
        errors,
      )
      if (!isBoundedString(p.displayName, 80)) errors.push(`${lbl}.profile.displayName invalid`)
      if (!isBoundedString(p.email, 160)) errors.push(`${lbl}.profile.email invalid`)
      if ('photoURL' in p && p.photoURL !== null && !isBoundedString(p.photoURL, 500)) {
        errors.push(`${lbl}.profile.photoURL invalid`)
      }
      if (p.locale !== 'id' && p.locale !== 'en') errors.push(`${lbl}.profile.locale invalid`)
      if (p.currency !== 'IDR') errors.push(`${lbl}.profile.currency must be IDR`)
      if (typeof p.createdAt !== 'number' || !Number.isFinite(p.createdAt) || p.createdAt <= 0) {
        errors.push(`${lbl}.profile.createdAt must be > 0`)
      }
    }
    const s = userDoc.settings
    if (!s || typeof s !== 'object') {
      errors.push(`${lbl}: missing settings object`)
    } else {
      validateAllowedAndRequiredKeys(
        s,
        ['lastUsedPocketId', 'hideAmounts'],
        ['lastUsedPocketId', 'hideAmounts'],
        `${lbl}.settings`,
        errors,
      )
      if (!isBoundedString(s.lastUsedPocketId, 128)) {
        errors.push(`${lbl}.settings.lastUsedPocketId invalid`)
      }
      if (typeof s.hideAmounts !== 'boolean') {
        errors.push(`${lbl}.settings.hideAmounts must be boolean`)
      }
    }
  }

  // 2. Validate Pockets (mainPocket + migrated pockets)
  const pocketIds = new Set()
  const allPockets = [
    ...(bundle.bootstrap?.mainPocket ? [bundle.bootstrap.mainPocket] : []),
    ...(Array.isArray(bundle.pockets) ? bundle.pockets : []),
  ]
  const POCKET_REQUIRED = [
    'ownerUid',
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
  ]
  const POCKET_ALLOWED = ['id', 'coupleId', ...POCKET_REQUIRED]

  for (const p of allPockets) {
    const lbl = `pockets/${p?.id ?? '?'}`
    if (!p || typeof p !== 'object') {
      errors.push(`${lbl}: pocket must be an object`)
      continue
    }
    validateAllowedAndRequiredKeys(p, POCKET_REQUIRED, POCKET_ALLOWED, lbl, errors)
    if ('id' in p) {
      if (!isValidFirestoreDocId(p.id, 128)) errors.push(`${lbl}: invalid id`)
      if (pocketIds.has(p.id)) errors.push(`${lbl}: duplicate pocket id`)
      pocketIds.add(p.id)
    }
    if (!isValidFirestoreDocId(p.ownerUid, 128)) errors.push(`${lbl}: invalid ownerUid`)
    if ('coupleId' in p && p.coupleId !== null && !isBoundedString(p.coupleId, 128)) {
      errors.push(`${lbl}: invalid coupleId`)
    }
    if (!isNonEmptyBoundedString(p.name, 60)) errors.push(`${lbl}: invalid name (1..60)`)
    if (!isBoundedString(p.color, 20)) errors.push(`${lbl}: invalid color (<=20)`)
    if (!isBoundedString(p.icon, 16)) errors.push(`${lbl}: invalid icon (<=16)`)
    if (!['wallet', 'budget', 'goal'].includes(p.mode)) errors.push(`${lbl}: invalid mode`)
    if (!['private', 'readonly', 'shared'].includes(p.visibility)) {
      errors.push(`${lbl}: invalid visibility`)
    }
    if (typeof p.initialBalance !== 'number' || !Number.isFinite(p.initialBalance)) {
      errors.push(`${lbl}: initialBalance must be finite number`)
    }
    if (
      p.monthlyBudget !== null &&
      (typeof p.monthlyBudget !== 'number' || !Number.isFinite(p.monthlyBudget) || p.monthlyBudget < 0)
    ) {
      errors.push(`${lbl}: monthlyBudget must be null or >= 0`)
    }
    if (
      p.targetAmount !== null &&
      (typeof p.targetAmount !== 'number' || !Number.isFinite(p.targetAmount) || p.targetAmount < 0)
    ) {
      errors.push(`${lbl}: targetAmount must be null or >= 0`)
    }
    if (p.archived !== false) errors.push(`${lbl}: archived must be false on create`)
    if (!isValidUidList(p.readableUids)) errors.push(`${lbl}: invalid readableUids`)
    if (!isValidUidList(p.writableUids)) errors.push(`${lbl}: invalid writableUids`)
    if (Array.isArray(p.readableUids) && Array.isArray(p.writableUids)) {
      if (!p.writableUids.every((u) => p.readableUids.includes(u))) {
        errors.push(`${lbl}: writableUids must be subset of readableUids`)
      }
      if (!p.readableUids.includes(p.ownerUid) || !p.writableUids.includes(p.ownerUid)) {
        errors.push(`${lbl}: ownerUid must be in readableUids and writableUids`)
      }
      if (p.visibility === 'private' && (p.readableUids.length !== 1 || p.writableUids.length !== 1)) {
        errors.push(`${lbl}: private pocket must have exactly 1 readableUid and writableUid`)
      }
    }
    if (typeof p.createdAt !== 'number' || !Number.isFinite(p.createdAt) || p.createdAt <= 0) {
      errors.push(`${lbl}: createdAt must be > 0`)
    }
  }

  // 3. Validate Categories
  const categoryIds = new Set()
  const CAT_REQUIRED = ['ownerUid', 'emoji', 'color', 'readableUids']
  const CAT_ALLOWED = [
    'id',
    'ownerUid',
    'coupleId',
    'label',
    'labelId',
    'labelEn',
    'emoji',
    'color',
    'isCustom',
    'readableUids',
    'createdAt',
  ]

  for (const c of Array.isArray(bundle.categories) ? bundle.categories : []) {
    const lbl = `categories/${c?.id ?? '?'}`
    if (!c || typeof c !== 'object') {
      errors.push(`${lbl}: category must be an object`)
      continue
    }
    validateAllowedAndRequiredKeys(c, CAT_REQUIRED, CAT_ALLOWED, lbl, errors)
    if ('id' in c) {
      // Transactions enforce categoryId.size() <= 50, so category IDs must be <= 50
      if (!isValidFirestoreDocId(c.id, 50)) errors.push(`${lbl}: id must be valid doc ID 1..50 chars`)
      if (categoryIds.has(c.id)) errors.push(`${lbl}: duplicate category id`)
      categoryIds.add(c.id)
    }
    if (!isValidFirestoreDocId(c.ownerUid, 128)) errors.push(`${lbl}: invalid ownerUid`)
    if ('coupleId' in c && c.coupleId !== null && !isBoundedString(c.coupleId, 128)) {
      errors.push(`${lbl}: invalid coupleId`)
    }
    if ('label' in c && !isNonEmptyBoundedString(c.label, 50)) {
      errors.push(`${lbl}: label must be 1..50 chars`)
    }
    if ('labelId' in c && !isNonEmptyBoundedString(c.labelId, 50)) {
      errors.push(`${lbl}: labelId must be 1..50 chars`)
    }
    if ('labelEn' in c && !isNonEmptyBoundedString(c.labelEn, 50)) {
      errors.push(`${lbl}: labelEn must be 1..50 chars`)
    }
    if (!('label' in c) && !('labelId' in c && 'labelEn' in c)) {
      errors.push(`${lbl}: requires label or both labelId and labelEn`)
    }
    if (!isNonEmptyBoundedString(c.emoji, 16)) errors.push(`${lbl}: emoji must be 1..16 chars`)
    if (!isNonEmptyBoundedString(c.color, 20)) errors.push(`${lbl}: color must be 1..20 chars`)
    if ('isCustom' in c && typeof c.isCustom !== 'boolean') {
      errors.push(`${lbl}: isCustom must be boolean`)
    }
    if (!isValidUidList(c.readableUids) || !c.readableUids.includes(c.ownerUid)) {
      errors.push(`${lbl}: readableUids invalid or missing ownerUid`)
    }
    if (
      'createdAt' in c &&
      (typeof c.createdAt !== 'number' || !Number.isFinite(c.createdAt) || c.createdAt <= 0)
    ) {
      errors.push(`${lbl}: createdAt must be > 0`)
    }
  }

  // 4. Validate Transactions
  const txIds = new Set()
  const TX_REQUIRED = [
    'pocketId',
    'type',
    'amount',
    'categoryId',
    'note',
    'date',
    'monthKey',
    'createdByUid',
    'createdByName',
    'readableUids',
    'writableUids',
    'createdAt',
  ]
  const TX_ALLOWED = [
    'id',
    'transferGroupId',
    'transferDirection',
    'counterpartyLabel',
    ...TX_REQUIRED,
  ]

  for (const t of Array.isArray(bundle.transactions) ? bundle.transactions : []) {
    const lbl = `transactions/${t?.id ?? '?'}`
    if (!t || typeof t !== 'object') {
      errors.push(`${lbl}: transaction must be an object`)
      continue
    }
    validateAllowedAndRequiredKeys(t, TX_REQUIRED, TX_ALLOWED, lbl, errors)
    if ('id' in t) {
      if (!isValidFirestoreDocId(t.id, 128)) errors.push(`${lbl}: invalid id`)
      if (txIds.has(t.id)) errors.push(`${lbl}: duplicate transaction id`)
      txIds.add(t.id)
    }
    if (!isValidFirestoreDocId(t.pocketId, 128)) {
      errors.push(`${lbl}: invalid pocketId`)
    } else if (pocketIds.size > 0 && !pocketIds.has(t.pocketId)) {
      errors.push(`${lbl}: pocketId "${t.pocketId}" not found in bundle pockets`)
    }
    if (!['expense', 'income', 'transfer', 'refund'].includes(t.type)) {
      errors.push(`${lbl}: invalid type "${t.type}"`)
    }
    if (typeof t.amount !== 'number' || !Number.isFinite(t.amount) || t.amount <= 0) {
      errors.push(`${lbl}: amount must be finite number > 0`)
    }
    if (!isValidFirestoreDocId(t.categoryId, 50)) {
      errors.push(`${lbl}: categoryId must be valid ID 1..50 chars`)
    } else if (!ALL_DEFAULT_CATEGORY_IDS.has(t.categoryId) && !categoryIds.has(t.categoryId)) {
      errors.push(`${lbl}: categoryId "${t.categoryId}" is neither default nor in bundle categories`)
    }
    if (!isBoundedString(t.note, 300)) errors.push(`${lbl}: note must be string <= 300 chars`)
    if (!isValidCalendarYmd(t.date)) {
      errors.push(`${lbl}: invalid date "${t.date}"`)
    }
    if (typeof t.monthKey !== 'string' || !MONTH_KEY_RE.test(t.monthKey)) {
      errors.push(`${lbl}: invalid monthKey "${t.monthKey}"`)
    }
    if (typeof t.date === 'string' && typeof t.monthKey === 'string' && t.date.slice(0, 7) !== t.monthKey) {
      errors.push(`${lbl}: date[0:7] (${t.date.slice(0, 7)}) !== monthKey (${t.monthKey})`)
    }
    if (!isValidFirestoreDocId(t.createdByUid, 128)) errors.push(`${lbl}: invalid createdByUid`)
    if (!isBoundedString(t.createdByName, 80)) errors.push(`${lbl}: invalid createdByName (<=80)`)
    if ('transferGroupId' in t && t.transferGroupId !== null && !isBoundedString(t.transferGroupId, 128)) {
      errors.push(`${lbl}: invalid transferGroupId`)
    }
    if (
      'transferDirection' in t &&
      t.transferDirection !== null &&
      t.transferDirection !== 'out' &&
      t.transferDirection !== 'in'
    ) {
      errors.push(`${lbl}: invalid transferDirection`)
    }
    if ('counterpartyLabel' in t && t.counterpartyLabel !== null && !isBoundedString(t.counterpartyLabel, 100)) {
      errors.push(`${lbl}: invalid counterpartyLabel`)
    }
    if (!isValidUidList(t.readableUids)) errors.push(`${lbl}: invalid readableUids`)
    if (!isValidUidList(t.writableUids)) errors.push(`${lbl}: invalid writableUids`)
    if (Array.isArray(t.readableUids) && Array.isArray(t.writableUids)) {
      if (!t.writableUids.every((u) => t.readableUids.includes(u))) {
        errors.push(`${lbl}: writableUids must be subset of readableUids`)
      }
      if (!t.readableUids.includes(t.createdByUid) || !t.writableUids.includes(t.createdByUid)) {
        errors.push(`${lbl}: createdByUid must be in readableUids and writableUids`)
      }
    }
    if (typeof t.createdAt !== 'number' || !Number.isFinite(t.createdAt) || t.createdAt <= 0) {
      errors.push(`${lbl}: createdAt must be > 0`)
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

async function loadServiceAccountJson(pathOrJson) {
  const raw = pathOrJson.trim()
  if (raw.startsWith('{')) {
    return JSON.parse(raw)
  }
  const absPath = resolve(process.cwd(), raw)
  return JSON.parse(readFileSync(absPath, 'utf8'))
}

async function promptLine(question, silent = false) {
  if (!process.stdin.isTTY) {
    throw new Error(`Interactive input required for "${question}" but stdin is not a TTY. Provide credentials via env vars.`)
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    if (!silent) {
      return (await rl.question(question)).trim()
    }
    // Simple muted prompt on TTY
    process.stdout.write(question)
    return await new Promise((resolvePrompt) => {
      const stdin = process.stdin
      const wasRaw = stdin.isRaw
      if (typeof stdin.setRawMode === 'function') stdin.setRawMode(true)
      let buf = ''
      const onData = (ch) => {
        const str = ch.toString('utf8')
        if (str === '\r' || str === '\n' || str === '\u0004') {
          if (typeof stdin.setRawMode === 'function') stdin.setRawMode(Boolean(wasRaw))
          stdin.off('data', onData)
          process.stdout.write('\n')
          resolvePrompt(buf)
        } else if (str === '\u0003') {
          process.exit(130)
        } else if (str === '\u007f' || str === '\b') {
          buf = buf.slice(0, -1)
        } else {
          buf += str
        }
      }
      stdin.on('data', onData)
    })
  } finally {
    rl.close()
  }
}

async function readFromSourceInput(opts) {
  if (opts.inputFile) {
    const absPath = resolve(process.cwd(), opts.inputFile)
    const parsed = JSON.parse(readFileSync(absPath, 'utf8'))
    return {
      sourceProjectId: 'offline-fixture',
      data: {
        pockets: Array.isArray(parsed.pockets) ? parsed.pockets : [],
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
        expenseCategories: Array.isArray(parsed.expenseCategories) ? parsed.expenseCategories : [],
      },
    }
  }

  const saSpec =
    opts.sourceServiceAccount ||
    process.env.SOURCE_GOOGLE_APPLICATION_CREDENTIALS ||
    process.env.SOURCE_SERVICE_ACCOUNT_JSON

  if (saSpec) {
    let adminAppMod
    let adminFsMod
    try {
      adminAppMod = await import('firebase-admin/app')
      adminFsMod = await import('firebase-admin/firestore')
    } catch (err) {
      throw new Error(
        `Source service account provided, but firebase-admin is not installed (${err.message}). Use Client SDK env vars (SOURCE_FIREBASE_* + SOURCE_FB_EMAIL/SOURCE_FB_PASSWORD) or install firebase-admin.`,
      )
    }
    const sa = await loadServiceAccountJson(saSpec)
    const sourceApp = adminAppMod.initializeApp(
      {
        credential: adminAppMod.cert(sa),
        projectId: opts.sourceProjectId || sa.project_id || DEFAULT_SOURCE_PROJECT_ID,
      },
      `source-${Date.now()}`,
    )
    const db = adminFsMod.getFirestore(sourceApp)
    try {
      const baseRef = db.collection(SOURCE_WORKSPACE_COLLECTION).doc(SOURCE_WORKSPACE_DOC_ID)
      const [pSnap, eSnap, cSnap] = await Promise.all([
        baseRef.collection('pockets').get(),
        baseRef.collection('expenses').get(),
        baseRef.collection('expenseCategories').get(),
      ])
      return {
        sourceProjectId: sa.project_id || opts.sourceProjectId || DEFAULT_SOURCE_PROJECT_ID,
        data: {
          pockets: pSnap.docs.map((d) => ({ _docId: d.id, ...d.data() })),
          expenses: eSnap.docs.map((d) => ({ _docId: d.id, ...d.data() })),
          expenseCategories: cSnap.docs.map((d) => ({ _docId: d.id, ...d.data() })),
        },
      }
    } finally {
      await adminAppMod.deleteApp(sourceApp).catch(() => {})
    }
  }

  // Client SDK read-only path
  const apiKey = opts.sourceApiKey || process.env.SOURCE_FIREBASE_API_KEY
  const projectId =
    opts.sourceProjectId || process.env.SOURCE_FIREBASE_PROJECT_ID || DEFAULT_SOURCE_PROJECT_ID
  const authDomain =
    process.env.SOURCE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`

  if (!apiKey) {
    throw new Error(
      'Missing source Firebase config. Provide --input-file <path>, --source-service-account <path>, or SOURCE_FIREBASE_API_KEY (+ SOURCE_FB_EMAIL / SOURCE_FB_PASSWORD).',
    )
  }

  const email =
    process.env.SOURCE_FB_EMAIL ||
    process.env.FB_EMAIL ||
    (await promptLine('Source Firebase email: '))
  const password =
    process.env.SOURCE_FB_PASSWORD ||
    process.env.FB_PASSWORD ||
    (await promptLine('Source Firebase password: ', true))

  const { initializeApp, deleteApp } = await import('firebase/app')
  const { getAuth, signInWithEmailAndPassword, signOut } = await import('firebase/auth')
  const { collection, getDocs, getFirestore } = await import('firebase/firestore')

  const sourceApp = initializeApp(
    {
      apiKey,
      authDomain,
      projectId,
      storageBucket: process.env.SOURCE_FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com`,
      messagingSenderId: process.env.SOURCE_FIREBASE_MESSAGING_SENDER_ID || '',
      appId: process.env.SOURCE_FIREBASE_APP_ID || '',
    },
    `source-client-${Date.now()}`,
  )

  const auth = getAuth(sourceApp)
  const db = getFirestore(sourceApp)

  try {
    await signInWithEmailAndPassword(auth, email, password)
    const [pSnap, eSnap, cSnap] = await Promise.all([
      getDocs(collection(db, SOURCE_WORKSPACE_COLLECTION, SOURCE_WORKSPACE_DOC_ID, 'pockets')),
      getDocs(collection(db, SOURCE_WORKSPACE_COLLECTION, SOURCE_WORKSPACE_DOC_ID, 'expenses')),
      getDocs(
        collection(db, SOURCE_WORKSPACE_COLLECTION, SOURCE_WORKSPACE_DOC_ID, 'expenseCategories'),
      ),
    ])

    return {
      sourceProjectId: projectId,
      data: {
        pockets: pSnap.docs.map((d) => ({ _docId: d.id, ...d.data() })),
        expenses: eSnap.docs.map((d) => ({ _docId: d.id, ...d.data() })),
        expenseCategories: cSnap.docs.map((d) => ({ _docId: d.id, ...d.data() })),
      },
    }
  } finally {
    await signOut(auth).catch(() => {})
    await deleteApp(sourceApp).catch(() => {})
  }
}

async function createTargetWriter(opts) {
  const saSpec =
    opts.targetServiceAccount ||
    process.env.TARGET_GOOGLE_APPLICATION_CREDENTIALS ||
    process.env.TARGET_SERVICE_ACCOUNT_JSON ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS

  if (saSpec) {
    let adminAppMod
    let adminFsMod
    try {
      adminAppMod = await import('firebase-admin/app')
      adminFsMod = await import('firebase-admin/firestore')
    } catch (err) {
      throw new Error(
        `Target service account provided, but firebase-admin is not installed (${err.message}).`,
      )
    }
    const sa = await loadServiceAccountJson(saSpec)
    const projectId = sa.project_id || process.env.VITE_FIREBASE_PROJECT_ID || DEFAULT_TARGET_PROJECT_ID
    const targetApp = adminAppMod.initializeApp(
      {
        credential: adminAppMod.cert(sa),
        projectId,
      },
      `target-admin-${Date.now()}`,
    )
    const db = adminFsMod.getFirestore(targetApp)

    return {
      projectId,
      async getExistingDoc(colName, docId) {
        const snap = await db.collection(colName).doc(docId).get()
        return snap.exists ? snap.data() : null
      },
      async commitOperations(ops) {
        for (let i = 0; i < ops.length; i += BATCH_OP_LIMIT) {
          const chunk = ops.slice(i, i + BATCH_OP_LIMIT)
          const batch = db.batch()
          for (const op of chunk) {
            batch.set(db.collection(op.collection).doc(op.id), op.data)
          }
          await batch.commit()
        }
      },
      async close() {
        await adminAppMod.deleteApp(targetApp).catch(() => {})
      },
    }
  }

  // Target Client SDK path
  const apiKey = process.env.TARGET_FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY
  const projectId =
    process.env.TARGET_FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    DEFAULT_TARGET_PROJECT_ID
  const authDomain =
    process.env.TARGET_FIREBASE_AUTH_DOMAIN ||
    process.env.VITE_FIREBASE_AUTH_DOMAIN ||
    `${projectId}.firebaseapp.com`

  if (!apiKey) {
    throw new Error(
      'Missing target Firebase credentials for --commit. Provide --target-service-account / GOOGLE_APPLICATION_CREDENTIALS or VITE_FIREBASE_API_KEY + TARGET_FB_EMAIL/TARGET_FB_PASSWORD.',
    )
  }

  const email =
    process.env.TARGET_FB_EMAIL || (await promptLine('Target Firebase email: '))
  const password =
    process.env.TARGET_FB_PASSWORD || (await promptLine('Target Firebase password: ', true))

  const { initializeApp, deleteApp } = await import('firebase/app')
  const { getAuth, signInWithEmailAndPassword, signOut } = await import('firebase/auth')
  const { doc, getDoc, getFirestore, writeBatch } = await import('firebase/firestore')

  const targetApp = initializeApp(
    {
      apiKey,
      authDomain,
      projectId,
      storageBucket:
        process.env.TARGET_FIREBASE_STORAGE_BUCKET ||
        process.env.VITE_FIREBASE_STORAGE_BUCKET ||
        `${projectId}.appspot.com`,
      messagingSenderId:
        process.env.TARGET_FIREBASE_MESSAGING_SENDER_ID ||
        process.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
        '',
      appId: process.env.TARGET_FIREBASE_APP_ID || process.env.VITE_FIREBASE_APP_ID || '',
    },
    `target-client-${Date.now()}`,
  )

  const auth = getAuth(targetApp)
  const db = getFirestore(targetApp)

  const cred = await signInWithEmailAndPassword(auth, email, password)
  if (cred.user.uid !== opts.targetUid) {
    await signOut(auth).catch(() => {})
    await deleteApp(targetApp).catch(() => {})
    throw new Error(
      `Authenticated target UID "${cred.user.uid}" does not match --target-uid "${opts.targetUid}". Aborting commit.`,
    )
  }

  return {
    projectId,
    async getExistingDoc(colName, docId) {
      const snap = await getDoc(doc(db, colName, docId))
      return snap.exists() ? snap.data() : null
    },
    async commitOperations(ops) {
      for (let i = 0; i < ops.length; i += BATCH_OP_LIMIT) {
        const chunk = ops.slice(i, i + BATCH_OP_LIMIT)
        const batch = writeBatch(db)
        for (const op of chunk) {
          batch.set(doc(db, op.collection, op.id), op.data)
        }
        await batch.commit()
      }
    },
    async close() {
      await signOut(auth).catch(() => {})
      await deleteApp(targetApp).catch(() => {})
    },
  }
}

/**
 * Prepares idempotent commit operations while preserving existing `createdAt`
 * on already-migrated docs and skipping existing `users/{uid}` / `Dompet Utama`.
 */
export async function buildCommitOperations(bundle, targetWriter) {
  const ops = []
  const uid = bundle.meta.targetUid
  const mainPocketId = bundle.meta.mainPocketId

  const existingUser = await targetWriter.getExistingDoc('users', uid)
  if (!existingUser) {
    ops.push({ collection: 'users', id: uid, data: bundle.bootstrap.userDoc })
  }

  const existingMainPocket = await targetWriter.getExistingDoc('pockets', mainPocketId)
  if (!existingMainPocket) {
    ops.push({ collection: 'pockets', id: mainPocketId, data: bundle.bootstrap.mainPocket })
  }

  for (const pocket of bundle.pockets) {
    const existing = await targetWriter.getExistingDoc('pockets', pocket.id)
    const data = existing
      ? {
          ...pocket,
          ...('createdAt' in existing ? { createdAt: existing.createdAt } : {}),
          ...('visibility' in existing ? { visibility: existing.visibility } : {}),
          ...('readableUids' in existing ? { readableUids: existing.readableUids } : {}),
          ...('writableUids' in existing ? { writableUids: existing.writableUids } : {}),
          ...('archived' in existing ? { archived: existing.archived } : {}),
          ...('coupleId' in existing ? { coupleId: existing.coupleId } : {}),
        }
      : pocket
    ops.push({ collection: 'pockets', id: pocket.id, data })
  }

  for (const cat of bundle.categories) {
    const existing = await targetWriter.getExistingDoc('categories', cat.id)
    let data
    if (existing) {
      const { createdAt: _omitCreatedAt, ...catWithoutCreatedAt } = cat
      data = {
        ...catWithoutCreatedAt,
        ...('createdAt' in existing ? { createdAt: existing.createdAt } : {}),
        ...('coupleId' in existing ? { coupleId: existing.coupleId } : {}),
        ...('readableUids' in existing ? { readableUids: existing.readableUids } : {}),
      }
    } else {
      data = cat
    }
    ops.push({ collection: 'categories', id: cat.id, data })
  }

  for (const tx of bundle.transactions) {
    const existing = await targetWriter.getExistingDoc('transactions', tx.id)
    const data = existing
      ? {
          ...tx,
          ...('createdAt' in existing ? { createdAt: existing.createdAt } : {}),
          ...('readableUids' in existing ? { readableUids: existing.readableUids } : {}),
          ...('writableUids' in existing ? { writableUids: existing.writableUids } : {}),
        }
      : tx
    ops.push({ collection: 'transactions', id: tx.id, data })
  }

  return ops
}

export function formatDryRunSummary(report) {
  const s = report.summary
  const lines = [
    `=== Migration ${report.meta.dryRun ? 'DRY-RUN' : 'COMMIT'} Report ===`,
    `Target UID       : ${report.meta.targetUid}`,
    `Owner Email      : ${report.meta.ownerEmail ?? '(all owners)'}`,
    `Target Name      : ${report.meta.targetName}`,
    `Mode             : ${report.meta.mode}${report.meta.initialBalanceFromBudget ? ' (initialBalance=budget)' : ''}`,
    `Legacy Cat Policy: ${report.meta.legacyCatPolicy}`,
    `Main Pocket ID   : ${report.meta.mainPocketId}`,
    `Validation       : ${report.validation.valid ? 'PASSED' : `FAILED (${report.validation.errors.length} errors)`}`,
    '',
    'Counts:',
    `  Source         : pockets=${s.sourcePockets}, categories=${s.sourceCategories}, expenses=${s.sourceExpenses}`,
    `  Filtered Out   : pockets=${s.filteredOutPockets}, expenses=${s.filteredOutExpenses}`,
    `  Migrated       : pockets=${s.migratedPockets}, categories=${s.migratedCategories}, transactions=${s.migratedTransactions}`,
    `  Skipped        : transactions=${s.skippedTransactions}`,
    `  Pocket Remaps  : null/empty=${s.nullOrEmptyPocketRemaps}, orphaned=${s.orphanedPocketRemaps}, crossOwner=${s.crossOwnerPocketRemaps}`,
    `  Category Notes : legacyAutoCreated=${s.legacyCategoryAutoCreated}, unknownToLainnya=${s.unknownCategoryFallbacks}`,
    `  Tx Adjustments : missingType=${s.missingTypeDefaultedToExpense}, dateWibFallback=${s.dateFallbackToWibTimestamp}, noteTruncated=${s.noteTruncations}`,
  ]

  if (Object.keys(report.mappings.pockets).length > 0) {
    lines.push('', 'Pocket Mappings:')
    for (const [k, v] of Object.entries(report.mappings.pockets)) {
      lines.push(`  ${k} -> ${v}`)
    }
  }

  if (Object.keys(report.mappings.categories).length > 0) {
    lines.push('', 'Category Mappings:')
    for (const [k, v] of Object.entries(report.mappings.categories)) {
      lines.push(`  ${k || '(empty)'} -> ${v}`)
    }
  }

  if (report.warnings.length > 0) {
    lines.push('', `Warnings (${report.warnings.length}):`)
    for (const w of report.warnings) {
      lines.push(`  - ${w}`)
    }
  }

  if (report.pockets.length > 0) {
    lines.push('', 'Sample Migrated Pocket:', JSON.stringify(report.pockets[0], null, 2))
  }
  if (report.categories.length > 0) {
    lines.push('', 'Sample Migrated Category:', JSON.stringify(report.categories[0], null, 2))
  }
  if (report.transactions.length > 0) {
    lines.push('', 'Sample Migrated Transaction:', JSON.stringify(report.transactions[0], null, 2))
  }

  return lines.join('\n')
}

export async function runMigration(opts, deps = {}) {
  if (!deps.skipDotEnv) {
    loadDotEnv()
  }

  const sourceResult = deps.sourceReader
    ? await deps.sourceReader(opts)
    : await readFromSourceInput(opts)

  const transformed = transformMarriedToolsData(sourceResult.data, {
    targetUid: opts.targetUid,
    ownerEmail: opts.ownerEmail,
    targetName: opts.targetName,
    mode: opts.mode,
    initialBalanceFromBudget: opts.initialBalanceFromBudget,
    legacyCatPolicy: opts.legacyCatPolicy,
  })

  const validation = validateMigratedBundle(transformed)
  const report = {
    ...transformed,
    meta: {
      ...transformed.meta,
      dryRun: !opts.commit,
      sourceProjectId: sourceResult.sourceProjectId,
    },
    validation,
  }

  if (!validation.valid) {
    const err = new Error(
      `Migrated bundle failed firestore.rules validation:\n${validation.errors.join('\n')}`,
    )
    err.report = report
    throw err
  }

  if (opts.outReport) {
    const outPath = resolve(process.cwd(), opts.outReport)
    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  }

  if (opts.commit) {
    const writer = deps.targetWriter ? await deps.targetWriter(opts) : await createTargetWriter(opts)
    try {
      if (
        sourceResult.sourceProjectId &&
        writer.projectId &&
        sourceResult.sourceProjectId === writer.projectId
      ) {
        throw new Error(
          `Refusing --commit: sourceProjectId and targetProjectId are both "${writer.projectId}"`,
        )
      }
      const ops = await buildCommitOperations(report, writer)
      await writer.commitOperations(ops)
      report.meta.committedOps = ops.length
    } finally {
      if (typeof writer.close === 'function') {
        await writer.close()
      }
    }
  }

  return report
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2))
  if (opts.help) {
    process.stdout.write(getHelpText())
    return
  }

  const report = await runMigration(opts)
  process.stdout.write(`${formatDryRunSummary(report)}\n`)
  if (opts.outReport) {
    process.stdout.write(`\nWrote JSON report to: ${resolve(process.cwd(), opts.outReport)}\n`)
  }
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href

if (isMainModule) {
  main().catch((err) => {
    process.stderr.write(`Error: ${err.message}\n`)
    process.exit(1)
  })
}
