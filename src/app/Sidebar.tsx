import { Ellipsis, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BrandMark } from "../ui/BrandMark";
import type { AppState, View } from "./appState";
import { NAVIGATION } from "./navigation";
import type { UpdateApp } from "./useAppState";
import { ViewLink } from "./ViewLink";
import { Explorer } from "./Explorer";

interface SidebarProps {
  readonly state: AppState;
  readonly update: UpdateApp;
}

const WIDTH_KEY = "ki-insights-navigation";
const SECTIONS: Partial<Record<View, string>> = {
  story: "Entdecken",
  companies: "Daten & Analysen",
  sources: "Nachschlagen",
};

function readCollapsed() {
  try {
    return localStorage.getItem(WIDTH_KEY) !== "expanded";
  } catch {
    return true;
  }
}

/** The same width across all views. Mobile uses a separate menu without changing it. */
export function Sidebar({ state, update }: SidebarProps) {
  const [isCollapsed, setCollapsed] = useState(readCollapsed);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const isExtra = NAVIGATION.some(({ view, isMain }) => view === state.view && !isMain);
  const ToggleIcon = isCollapsed ? PanelLeftOpen : PanelLeftClose;
  const MenuIcon = isMenuOpen ? X : Ellipsis;
  const navigationRef = useRef<HTMLElement>(null);

  function toggleWidth() {
    setCollapsed(!isCollapsed);
    try {
      localStorage.setItem(WIDTH_KEY, isCollapsed ? "expanded" : "compact");
    } catch {
      // Private browsing may only allow the in-memory preference.
    }
  }

  // The opened menu of a phone covers a part of the page, so there has to be a quick way back.
  useEffect(() => {
    if (!isMenuOpen) return undefined;
    const closeWithEscape = ({ key }: KeyboardEvent) => {
      if (key !== "Escape") return;
      setIsMenuOpen(false);
      moreRef.current?.focus();
    };
    const closeOutside = ({ target }: PointerEvent) => {
      if (target instanceof Node && !navigationRef.current?.contains(target)) setIsMenuOpen(false);
    };
    const closeMenu = () => {
      setIsMenuOpen(false);
    };
    window.addEventListener("pointerdown", closeOutside);
    window.addEventListener("popstate", closeMenu);
    window.addEventListener("keydown", closeWithEscape);
    return () => {
      window.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("popstate", closeMenu);
      window.removeEventListener("keydown", closeWithEscape);
    };
  }, [isMenuOpen]);

  return (
    <header className="sidebar" data-collapsed={isCollapsed}>
      <div className="sidebar-header">
        <ViewLink
          aria-label="KI Insights, zum Start"
          className="brand"
          state={state}
          update={update}
          view="story"
        >
          <BrandMark />
          <span className="brand-name">
            KI <span>Insights</span>
          </span>
        </ViewLink>
        <button
          aria-controls="primary-navigation"
          aria-expanded={!isCollapsed}
          aria-label="Breite Navigation"
          className="icon-button sidebar-toggle"
          title={isCollapsed ? "Navigation ausklappen" : "Navigation einklappen"}
          onClick={toggleWidth}
          type="button"
        >
          <ToggleIcon aria-hidden size={18} />
        </button>
      </div>

      <nav
        aria-label="Hauptnavigation"
        ref={navigationRef}
        className="navigation"
        data-open={isMenuOpen ? "" : undefined}
        id="primary-navigation"
      >
        <Explorer
          update={update}
          onNavigate={() => {
            setIsMenuOpen(false);
          }}
        />
        <ul>
          {NAVIGATION.map(({ view, label, icon: Icon, isMain, isWide }) => (
            <li data-extra={isMain ? undefined : ""} data-wide={isWide ? "" : undefined} key={view}>
              {SECTIONS[view] && <span className="navigation-section">{SECTIONS[view]}</span>}
              <ViewLink
                aria-current={state.view === view ? "page" : undefined}
                title={isCollapsed ? label : undefined}
                state={state}
                update={update}
                view={view}
                onNavigate={() => {
                  setIsMenuOpen(false);
                }}
              >
                <Icon aria-hidden size={20} strokeWidth={1.7} />
                <span className="navigation-label">{label}</span>
              </ViewLink>
            </li>
          ))}
          <li className="navigation-more">
            <button
              aria-controls="primary-navigation"
              aria-expanded={isMenuOpen}
              data-current={isExtra ? "" : undefined}
              onClick={() => {
                setIsMenuOpen(!isMenuOpen);
              }}
              ref={moreRef}
              type="button"
            >
              <MenuIcon aria-hidden size={20} strokeWidth={1.7} />
              <span className="navigation-label">Mehr</span>
            </button>
          </li>
        </ul>
      </nav>
    </header>
  );
}
