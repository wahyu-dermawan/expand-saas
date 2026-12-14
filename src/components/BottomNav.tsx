import { BarChart3, Home, Plus, User, Wallet } from 'lucide-react'
import { COPY } from '../lib/i18n'
import type { Locale } from '../types/models'

export type NavTab = 'beranda' | 'pocket' | 'ringkasan' | 'profil'

interface BottomNavProps {
  activeTab: NavTab
  onChangeTab: (tab: NavTab) => void
  onOpenQuickLog: () => void
  locale: Locale
}

export default function BottomNav({
  activeTab,
  onChangeTab,
  onOpenQuickLog,
  locale,
}: BottomNavProps) {
  const t = COPY[locale]

  const renderTab = (id: NavTab, label: string, Icon: typeof Home) => {
    const active = activeTab === id
    return (
      <button
        type="button"
        onClick={() => onChangeTab(id)}
        className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-bold transition ${
          active ? 'text-[var(--primary)]' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
        }`}
      >
        <Icon className="h-5 w-5" strokeWidth={active ? 2.1 : 1.75} />
        <span>{label}</span>
      </button>
    )
  }

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md pb-safe">
      <div className="mx-auto flex max-w-lg items-center justify-between px-2 pt-1.5">
        {renderTab('beranda', t.navHome, Home)}
        {renderTab('pocket', t.navPocket, Wallet)}

        {/* Center thumb-zone Quick-Log (+) */}
        <div className="flex flex-1 justify-center">
          <button
            type="button"
            onClick={onOpenQuickLog}
            aria-label={t.quickLogTitle}
            className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--primary-foreground)] shadow-[var(--shadow-elevated)] ring-4 ring-[var(--background)] active:scale-95 transition"
          >
            <Plus className="h-7 w-7" strokeWidth={2.25} />
          </button>
        </div>

        {renderTab('ringkasan', t.navAnalytics, BarChart3)}
        {renderTab('profil', t.navProfile, User)}
      </div>
    </nav>
  )
}
