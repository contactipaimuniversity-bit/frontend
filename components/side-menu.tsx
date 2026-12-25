"use client";

import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { House, type LucideIcon, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { UserAvatar } from "@/components/student-photo";
import { SETTINGS_ICON, pathForTab, sectionName, visibleSections } from "@/lib/navigation";
import { useBackCloses } from "@/lib/phone-back";
import { navigateTo, pathForView } from "@/lib/routes";
import { visibleSettings } from "@/lib/settings";
import { User } from "@/lib/types";

// Le menu glisse par-dessus la page. Il a toujours sa pleine largeur ; réduit, il
// n'en montre que la colonne des icônes. Rien n'est recalculé pendant le mouvement.

const MENU_KEY = "ipaim-menu-reduit";
const EASE = "cubic-bezier(.22,.8,.24,1)";
const SLIDE_MS = 280;
const PEEK_DELAY = 90;
const LEAVE_DELAY = 200;

const NARROW = "(max-width: 1023px)";
const subscribeToNarrow = (onChange: () => void) => {
  const media = window.matchMedia(NARROW);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};
const readReduced = () => {
  try {
    return window.localStorage.getItem(MENU_KEY) === "1";
  } catch {
    return false;
  }
};

export type SideMenuState = ReturnType<typeof useSideMenu>;

export function useSideMenu(content: RefObject<HTMLElement | null>) {
  const narrow = useSyncExternalStore(subscribeToNarrow, () => window.matchMedia(NARROW).matches, () => false);
  const [chosen, setChosen] = useState(readReduced);
  const [peek, setPeek] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const timer = useRef(0);
  const reduced = narrow || chosen;

  // La page prend sa nouvelle place en une fois, puis glisse jusqu'à elle.
  const shown = useRef(reduced);
  useLayoutEffect(() => {
    if (shown.current === reduced) return;
    shown.current = reduced;
    const page = content.current;
    if (!page || window.innerWidth <= 760 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const style = getComputedStyle(page);
    const shift = parseFloat(style.getPropertyValue("--menu")) - parseFloat(style.getPropertyValue("--rail"));
    page.animate([{ transform: `translateX(${reduced ? shift : -shift}px)` }, { transform: "none" }], { duration: SLIDE_MS, easing: EASE });
  }, [content, reduced]);

  const later = useCallback((open: boolean, delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPeek(open), delay);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const closeAll = useCallback(() => {
    window.clearTimeout(timer.current);
    setPeek(false);
    setDrawer(false);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeAll]);
  useBackCloses(closeAll, drawer || peek);
  // Au doigt, rien ne « quitte » le menu : un appui à côté le referme.
  useEffect(() => {
    if (!peek) return;
    const onPointer = (event: PointerEvent) => {
      if (!(event.target as Element).closest?.(".side")) closeAll();
    };
    window.addEventListener("pointerdown", onPointer);
    return () => window.removeEventListener("pointerdown", onPointer);
  }, [closeAll, peek]);

  const toggle = () => {
    window.clearTimeout(timer.current);
    // Écran étroit : le menu s'ouvre par-dessus, il ne reste pas ouvert.
    if (narrow) return setPeek(!peek);
    setPeek(false);
    setChosen(!chosen);
    try {
      window.localStorage.setItem(MENU_KEY, chosen ? "0" : "1");
    } catch {
      // Stockage indisponible : le choix vaut pour cette visite.
    }
  };
  return { narrow, reduced, peek: peek && reduced, drawer, later, closeAll, toggle, openDrawer: () => setDrawer(true) };
}

function SideItem({ icon: Icon, label, active, onClick }: { icon: LucideIcon; label: string; active?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="side-item" aria-current={active ? "page" : undefined} onClick={onClick}>
      <span className="side-icon"><Icon size={20} strokeWidth={1.8} aria-hidden="true" focusable="false" /></span>
      <span className="side-text">{label}</span>
    </button>
  );
}

// Les entrées de tous les jours, puis celles de la gestion.
const DAILY = ["etudiants", "candidats", "paiements", "cours"];

export function SideMenu({ user, active, menu }: { user: User | null; active: string; menu: SideMenuState }) {
  const sections = visibleSections(user);
  const daily = sections.filter((section) => DAILY.includes(section.key));
  const others = sections.filter((section) => !DAILY.includes(section.key));
  const seesSettings = visibleSettings(user).length > 0;
  const go = (path: string) => {
    if (menu.drawer || menu.narrow) menu.closeAll();
    navigateTo(path);
  };
  const entry = (section: (typeof sections)[number]) => {
    const main = section.tabs.filter((tab) => !tab.more);
    const tab = main[0] ?? section.tabs[0];
    return <SideItem key={section.key} icon={section.icon} label={sectionName(section)} active={active === section.key} onClick={() => go(pathForTab(tab))} />;
  };
  const name = [user?.prenom, user?.nom].filter(Boolean).join(" ") || "Mon compte";
  const reducedNow = menu.narrow ? !menu.peek : menu.reduced;
  return (
    <>
      <button type="button" className="side-scrim" aria-label="Fermer le menu" tabIndex={-1} onClick={menu.closeAll} />
      <aside
        className="side"
        onPointerEnter={(event) => { if (event.pointerType === "mouse" && menu.reduced) menu.later(true, PEEK_DELAY); }}
        onPointerLeave={(event) => { if (event.pointerType === "mouse" && menu.reduced) menu.later(false, LEAVE_DELAY); }}
        onFocus={(event) => { if (menu.reduced && event.target.matches(":focus-visible")) menu.later(true, 0); }}
        onBlur={(event) => { if (menu.reduced && !event.currentTarget.contains(event.relatedTarget as Node | null)) menu.later(false, 0); }}
      >
        <div className="side-in">
        <div className="side-head">
          <span className="side-logo"><BrandLogo compact /></span>
          <span className="side-text side-name">IPAIM<small>Système de Gestion Intégré</small></span>
        </div>
        <nav className="side-nav" aria-label="Menu">
          <SideItem icon={House} label="Accueil" active={active === "accueil"} onClick={() => go("/")} />
          {daily.map(entry)}
          {others.length > 0 && daily.length > 0 && <span className="side-line" aria-hidden="true" />}
          {others.map(entry)}
          {seesSettings && <>
            <span className="side-line" aria-hidden="true" />
            <SideItem icon={SETTINGS_ICON} label="Réglages" active={active === "reglages"} onClick={() => go("/parametres")} />
          </>}
        </nav>
        <div className="side-foot">
          <button type="button" className="side-item side-toggle" aria-expanded={!reducedNow} onClick={menu.toggle}>
            <span className="side-icon">{reducedNow ? <PanelLeftOpen size={20} strokeWidth={1.8} aria-hidden="true" /> : <PanelLeftClose size={20} strokeWidth={1.8} aria-hidden="true" />}</span>
            <span className="side-text">{menu.reduced && !menu.narrow ? "Garder le menu ouvert" : "Réduire le menu"}</span>
          </button>
          <button type="button" className="side-item side-user" aria-current={active === "compte" ? "page" : undefined} aria-label={`Mon compte : ${name}`} onClick={() => go(pathForView("Profil"))}>
            <span className="side-icon"><UserAvatar user={user} /></span>
            <span className="side-text"><strong>{name}</strong><small>Mon compte</small></span>
          </button>
        </div>
        </div>
      </aside>
    </>
  );
}
