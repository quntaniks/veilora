import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type AppTab = 'home' | 'vpn' | 'filterLists' | 'rules' | 'settings';

export const SIDEBAR_MIN_WIDTH = 160;
export const SIDEBAR_MAX_WIDTH = 320;
export const SIDEBAR_COLLAPSED_WIDTH = 64;
const COLLAPSE_SLOP = 56;
const CLICK_THRESHOLD = 4;
const TOOLTIP_OPEN_DELAY = 200;
const TOOLTIP_SKIP_WINDOW = 300;

function NavIcon({ id }: { id: AppTab }): ReactNode {
  const common = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  };

  switch (id) {
    case 'home':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case 'vpn':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8" />
          <path d="M3.6 15h16.8" />
          <path d="M12 3a13.5 13.5 0 0 0 0 18" />
          <path d="M12 3a13.5 13.5 0 0 1 0 18" />
        </svg>
      );
    case 'filterLists':
      return (
        <svg {...common}>
          <path d="M4 5h16l-6.2 7.4v5.1l-3.6 1.5v-6.6L4 5z" />
        </svg>
      );
    case 'rules':
      return (
        <svg {...common}>
          <path d="M8 8l-4 4 4 4" />
          <path d="M16 8l4 4-4 4" />
          <path d="M13.5 5l-3 14" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
  }
}

const items: { id: AppTab }[] = [
  { id: 'home' },
  { id: 'vpn' },
  { id: 'filterLists' },
  { id: 'rules' },
  { id: 'settings' },
];

interface NavigationProps {
  active: AppTab;
  onChange: (tab: AppTab) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  width: number;
  onWidthChange: (width: number) => void;
  onResizingChange?: (resizing: boolean) => void;
}

export function Navigation({
  active,
  onChange,
  open,
  onOpenChange,
  width,
  onWidthChange,
  onResizingChange,
}: NavigationProps) {
  const { t } = useTranslation();

  const [hovered, setHovered] = useState<number | null>(null);
  const [lastHovered, setLastHovered] = useState<number>(0);
  const [canSlideHover, setCanSlideHover] = useState(false);
  const [collapsePreview, setCollapsePreview] = useState(false);
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const [tooltipTop, setTooltipTop] = useState(0);

  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tooltipTimer = useRef<number | null>(null);
  const lastClosedAt = useRef<number>(0);
  const selected = Math.max(
    0,
    items.findIndex((item) => item.id === active),
  );

  const clearTooltipTimer = useCallback(() => {
    if (tooltipTimer.current !== null) {
      window.clearTimeout(tooltipTimer.current);
      tooltipTimer.current = null;
    }
  }, []);

  useEffect(() => clearTooltipTimer, [clearTooltipTimer]);

  useEffect(() => {
    if (!tooltipOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTooltipOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tooltipOpen]);

  const updateHover = useCallback(
    (index: number | null) => {
      clearTooltipTimer();
      if (index === null) {
        setHovered(null);
        setCanSlideHover(false);
        setTooltipOpen((prev) => {
          if (prev) lastClosedAt.current = performance.now();
          return false;
        });
        return;
      }

      setCanSlideHover(hovered !== null && hovered !== index);
      setHovered(index);
      setLastHovered(index);

      if (!open) {
        const el = rowRefs.current[index];
        if (el) {
          const rect = el.getBoundingClientRect();
          setTooltipTop(rect.top + rect.height / 2);
        }
        const withinSkipWindow = tooltipOpen || performance.now() - lastClosedAt.current < TOOLTIP_SKIP_WINDOW;
        if (withinSkipWindow) {
          setTooltipOpen(true);
        } else {
          tooltipTimer.current = window.setTimeout(() => {
            setTooltipOpen(true);
          }, TOOLTIP_OPEN_DELAY);
        }
      } else {
        setTooltipOpen(false);
      }
    },
    [hovered, open, tooltipOpen, clearTooltipTimer],
  );

  // Fluid hover: pick row whose vertical center is nearest pointer (gaps included)
  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    let bestIdx: number | null = null;
    let bestDist = Infinity;
    rowRefs.current.forEach((el, idx) => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dist = Math.abs(e.clientY - (rect.top + rect.height / 2));
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    if (bestIdx !== null && bestIdx !== hovered) {
      updateHover(bestIdx);
    }
  };

  // Drag-resize rail: click (<4px) toggles, drag clamps [160..320], drag >=56px past min collapses
  const handleRailPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = open ? width : SIDEBAR_COLLAPSED_WIDTH;
    let moved = false;
    let willCollapse = false;

    onResizingChange?.(true);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (Math.abs(dx) >= CLICK_THRESHOLD) moved = true;
      if (!moved) return;

      const raw = startWidth + dx;
      willCollapse = raw <= SIDEBAR_MIN_WIDTH - COLLAPSE_SLOP;
      setCollapsePreview(open && willCollapse);
      if (!willCollapse) {
        if (!open) onOpenChange(true);
        onWidthChange(Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, raw)));
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onResizingChange?.(false);
      setCollapsePreview(false);

      if (!moved) {
        onOpenChange(!open);
      } else if (willCollapse) {
        onOpenChange(false);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <nav
      id="app-sidebar"
      className={`sidebar ${open ? 'is-open' : 'is-collapsed'} ${collapsePreview ? 'is-collapse-preview' : ''}`}
      aria-label={t('ui.navigation')}
    >
      <div className="sidebar__inner">
        <div
          className="navigation-track"
          style={
            {
              '--nav-active': selected,
              '--nav-hover': lastHovered,
            } as CSSProperties
          }
          onPointerMove={handleTrackPointerMove}
          onPointerLeave={() => updateHover(null)}
        >
          <span
            className={`navigation-hover ${hovered !== null ? 'is-visible' : ''} ${canSlideHover ? 'can-slide' : ''}`}
            aria-hidden="true"
          />
          <span className="navigation-active" aria-hidden="true" />
          {items.map((item, index) => (
            <button
              key={item.id}
              ref={(el) => {
                rowRefs.current[index] = el;
              }}
              type="button"
              className="navigation-item"
              aria-current={active === item.id ? 'page' : undefined}
              aria-label={item.id === 'home' ? t('ui.overview') : t(`app.tabs.${item.id}`)}
              title={
                open
                  ? `${item.id === 'home' ? t('ui.overview') : t(`app.tabs.${item.id}`)} (Ctrl+${index + 1})`
                  : undefined
              }
              onFocus={() => updateHover(index)}
              onBlur={() => updateHover(null)}
              onClick={() => {
                clearTooltipTimer();
                setTooltipOpen(false);
                onChange(item.id);
              }}
            >
              <NavIcon id={item.id} />
              <span className="navigation-item__label">
                {item.id === 'home' ? t('ui.overview') : t(`app.tabs.${item.id}`)}
              </span>
            </button>
          ))}
        </div>

        <div className="sidebar__footer">
          <button
            type="button"
            className="sidebar__expand-btn"
            aria-label={open ? 'Collapse navigation rail' : 'Expand navigation rail'}
            aria-expanded={open}
            title={`${open ? 'Collapse rail' : 'Expand rail'} ([)`}
            onClick={() => onOpenChange(!open)}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {open ? <path d="M15 18l-6-6 6-6" /> : <path d="M9 18l6-6-6-6" />}
            </svg>
          </button>
        </div>
      </div>

      {!open && (
        <div
          role="tooltip"
          className={`sidebar-tooltip ${tooltipOpen ? 'is-visible' : ''}`}
          style={{ top: `${tooltipTop}px` }}
          aria-hidden={!tooltipOpen}
        >
          {items[lastHovered]?.id === 'home' ? t('ui.overview') : t(`app.tabs.${items[lastHovered]?.id ?? 'home'}`)}
        </div>
      )}

      <div
        className="sidebar__rail"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize or toggle sidebar"
        title="Drag to resize · Click to toggle ([)"
        onPointerDown={handleRailPointerDown}
      />
    </nav>
  );
}
