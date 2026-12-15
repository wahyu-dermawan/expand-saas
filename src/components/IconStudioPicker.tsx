import { useMemo, useState } from 'react'
import { Check, Search, Smile, Sparkles, Type } from 'lucide-react'
import {
  deriveMonogram,
  ICON_COLOR_SWATCHES,
  ICON_GROUPS,
  parseIconValue,
  searchIconItems,
  type IconGroupId,
} from '../lib/iconRegistry'
import type { Locale } from '../types/models'
import EntityIcon from './EntityIcon'

export interface IconStudioPickerProps {
  value: string
  color: string
  onChangeValue: (nextValue: string) => void
  onChangeColor: (nextColor: string) => void
  previewLabel?: string
  locale: Locale
}

type StudioTab = 'vector' | 'mono' | 'emoji'

const QUICK_CUSTOM_EMOJIS = ['🍜', '🧋', '🍣', '✈️', '🏋️', '🎸', '🐶', '🌿', '💍', '📚', '🛵', '🎯']

export default function IconStudioPicker({
  value,
  color,
  onChangeValue,
  onChangeColor,
  previewLabel,
  locale,
}: IconStudioPickerProps) {
  const isEn = locale === 'en'
  const parsed = useMemo(() => parseIconValue(value), [value])

  const [tab, setTab] = useState<StudioTab>(() =>
    parsed.kind === 'mono' ? 'mono' : parsed.kind === 'emoji' ? 'emoji' : 'vector',
  )
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<IconGroupId>('all')
  const [monoInput, setMonoInput] = useState(() =>
    parsed.kind === 'mono' ? parsed.letters : deriveMonogram(previewLabel || '', 'EK'),
  )
  const [emojiInput, setEmojiInput] = useState(() =>
    parsed.kind === 'emoji' ? parsed.emoji : '',
  )

  const filteredIcons = useMemo(() => searchIconItems(query, group), [query, group])

  const tabs: { id: StudioTab; label: string; Icon: typeof Sparkles }[] = [
    { id: 'vector', label: isEn ? 'Icons' : 'Ikon', Icon: Sparkles },
    { id: 'mono', label: isEn ? 'Monogram' : 'Monogram', Icon: Type },
    { id: 'emoji', label: isEn ? 'Emoji' : 'Emoji', Icon: Smile },
  ]

  function handleSelectTab(next: StudioTab) {
    setTab(next)
    if (next === 'mono') {
      const letters = deriveMonogram(previewLabel || monoInput || 'EK')
      setMonoInput(letters)
      onChangeValue(`mono:${letters}`)
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3">
      {/* Live Preview Header */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <EntityIcon value={value} color={color} size="lg" variant="soft" />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-[var(--foreground)]">
              {previewLabel?.trim() || (isEn ? 'Icon Preview' : 'Pratinjau Ikon')}
            </p>
            <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
              {parsed.kind === 'vector'
                ? isEn
                  ? 'Vector icon'
                  : 'Ikon vektor'
                : parsed.kind === 'mono'
                  ? isEn
                    ? `Monogram · ${parsed.letters}`
                    : `Monogram · ${parsed.letters}`
                  : isEn
                    ? 'Custom emoji'
                    : 'Emoji bebas'}
            </p>
          </div>
        </div>
        <EntityIcon value={value} color={color} size="sm" variant="solid" />
      </div>

      {/* Mode Tabs: Vector / Monogram / Emoji */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border)] bg-[var(--muted)] p-1">
        {tabs.map((item) => {
          const active = tab === item.id
          const TabIcon = item.Icon
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition ${
                active
                  ? 'bg-[var(--surface)] text-[var(--primary)] shadow-2xs'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              <TabIcon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          )
        })}
      </div>

      {/* Mode 1: 60+ Searchable Vector Icons */}
      {tab === 'vector' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 focus-within:border-[var(--primary)]">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isEn
                  ? 'Search icons (coffee, fuel, gym, pet)...'
                  : 'Cari ikon (kopi, bensin, gym, kucing)...'
              }
              className="w-full bg-transparent text-xs font-medium text-[var(--foreground)] placeholder:text-[var(--subtle-foreground)] outline-none focus-visible:outline-none"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {ICON_GROUPS.map((g) => {
              const active = group === g.id
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroup(g.id)}
                  className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                    active
                      ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-hover)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {isEn ? g.labelEn : g.labelId}
                </button>
              )
            })}
          </div>

          <div className="grid max-h-44 grid-cols-6 gap-1.5 overflow-y-auto pr-0.5">
            {filteredIcons.map((item) => {
              const encoded = `icon:${item.id}`
              const active = parsed.kind === 'vector' && parsed.iconId === item.id
              const ItemIcon = item.Icon
              return (
                <button
                  key={item.id}
                  type="button"
                  title={isEn ? item.labelEn : item.labelId}
                  aria-label={isEn ? item.labelEn : item.labelId}
                  onClick={() => onChangeValue(encoded)}
                  style={
                    active
                      ? {
                          borderColor: color,
                          backgroundColor: `${color}1A`,
                          color,
                        }
                      : undefined
                  }
                  className={`flex h-10 items-center justify-center rounded-xl border transition active:scale-95 ${
                    active
                      ? ''
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <ItemIcon className="h-4 w-4" strokeWidth={1.9} />
                </button>
              )
            })}
            {filteredIcons.length === 0 && (
              <p className="col-span-6 py-4 text-center text-xs font-medium text-[var(--muted-foreground)]">
                {isEn
                  ? 'No icon found — try Monogram or Emoji tab!'
                  : 'Ikon tidak ditemukan — coba tab Monogram atau Emoji!'}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Mode 2: Custom 1-2 Letter Monogram */}
      {tab === 'mono' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={2}
              value={monoInput}
              onChange={(e) => {
                const clean = e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 2)
                setMonoInput(clean)
                if (clean) onChangeValue(`mono:${clean}`)
              }}
              placeholder="KO"
              className="h-11 w-24 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-center text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
            />
            <button
              type="button"
              onClick={() => {
                const auto = deriveMonogram(previewLabel || '', 'EK')
                setMonoInput(auto)
                onChangeValue(`mono:${auto}`)
              }}
              className="h-11 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition"
            >
              {isEn ? 'Auto from name' : 'Otomatis dari nama'}
            </button>
          </div>
          <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
            {isEn
              ? 'Clean 1–2 letter initials (e.g. KO for Coffee, BP for BPJS, GY for Gym).'
              : 'Inisial 1–2 huruf yang rapi (mis. KO untuk Kopi, BP untuk BPJS, GY untuk Gym).'}
          </p>
        </div>
      )}

      {/* Mode 3: Free Custom Emoji */}
      {tab === 'emoji' && (
        <div className="space-y-2.5">
          <input
            type="text"
            value={emojiInput}
            onChange={(e) => {
              const next = e.target.value.trim()
              setEmojiInput(next)
              if (next) onChangeValue(next)
            }}
            placeholder={isEn ? 'Type or paste any emoji...' : 'Ketik atau tempel emoji bebas...'}
            className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--foreground)] placeholder:text-[var(--subtle-foreground)] outline-none focus:border-[var(--primary)]"
          />
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CUSTOM_EMOJIS.map((em) => {
              const active = value === em
              return (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    setEmojiInput(em)
                    onChangeValue(em)
                  }}
                  className={`flex h-9 w-9 items-center justify-center rounded-xl border text-base transition active:scale-95 ${
                    active
                      ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                      : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {em}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* 12 Curated Nusantara-Calm Color Swatches */}
      <div className="space-y-1.5 pt-1">
        <p className="text-[11px] font-bold text-[var(--muted-foreground)]">
          {isEn ? 'Badge Color' : 'Warna Ikon'}
        </p>
        <div className="flex flex-wrap gap-2">
          {ICON_COLOR_SWATCHES.map((swatch) => {
            const active = color.toLowerCase() === swatch.toLowerCase()
            return (
              <button
                key={swatch}
                type="button"
                aria-label={`Color ${swatch}`}
                onClick={() => onChangeColor(swatch)}
                style={{ backgroundColor: swatch }}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 ${
                  active ? 'ring-2 ring-offset-2 ring-[var(--foreground)] scale-105' : 'opacity-85 hover:opacity-100'
                }`}
              >
                {active && <Check className="h-3.5 w-3.5 text-[var(--primary-foreground)]" strokeWidth={2.5} />}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
