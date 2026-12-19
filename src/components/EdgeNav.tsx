import { cn } from '@/lib/utils';
import type { VaultTabId } from '@/components/Navbar';

const EDGE_TABS: { id: VaultTabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'my-research', label: 'Research' },
  { id: 'commands', label: 'Commands' },
  { id: 'tools', label: 'Tools' },
  { id: 'users', label: 'Users' },
  { id: 'chat', label: 'Chat' },
];

/**
 * Floating right-edge pill nav (BL00D.MONEY style): vertical stack of
 * tiny mono pills, active pill inverted, hover inverts too.
 * Desktop only — the top navbar covers smaller screens.
 */
export function EdgeNav({
  activeTab,
  onSelectTab,
}: {
  activeTab: VaultTabId;
  onSelectTab: (tab: VaultTabId) => void;
}) {
  return (
    <nav
      aria-label="Quick navigation"
      className="fixed right-4 top-1/2 z-40 hidden -translate-y-1/2 flex-col items-end gap-1.5 xl:flex"
    >
      {EDGE_TABS.map((tab, i) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            data-sfx="own"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelectTab(tab.id)}
            className={cn(
              'flex items-center gap-2 rounded-full border px-3.5 py-1.5 font-mono-tech text-[10px] uppercase tracking-[0.22em] backdrop-blur transition-colors duration-150',
              isActive
                ? 'border-ink bg-ink font-semibold text-void'
                : 'border-accent/25 bg-void/70 text-muted hover:border-ink hover:bg-ink hover:text-void'
            )}
          >
            <span aria-hidden="true" className={isActive ? 'opacity-60' : 'text-accent'}>
              {String(i + 1).padStart(2, '0')}
            </span>
            {tab.label}
          </button>
        );
      })}
    </nav>
  );
}
