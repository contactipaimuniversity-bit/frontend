"use client";

import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CircleHelp, Menu, RefreshCw } from "lucide-react";
import { GlobalSearch } from "@/components/global-search";
import { HelpDrawer } from "@/components/help-drawer";
import { HowReminder } from "@/components/how-to";
import { OfflineSync } from "@/components/offline-sync";
import { PageTabs } from "@/components/page-tabs";
import { SideMenu, useSideMenu } from "@/components/side-menu";
import { BackButton, PageChromeProvider, useLocationSearch } from "@/components/ui-kit";
import { NavTab, VisibleSection, hiddenTab, locate, screenLabel, sectionName } from "@/lib/navigation";
import { pathForView, restorePosition } from "@/lib/routes";
import { isSetting, settingAt } from "@/lib/settings";
import { User, ViewName } from "@/lib/types";
import { Work } from "@/lib/work";

type Place = { active: string; title: string; back?: string; section?: VisibleSection; tab?: NavTab };

// Des écrans ouverts depuis « Mon compte », et qui y ramènent.
const OWN_SCREENS: ViewName[] = ["Mon évaluation", "Synchronisation", "À propos du SGI"];

// Où est-on ? L'entrée du menu à allumer, le nom de l'écran, ses onglets et son retour.
function placeOf(user: User | null, view: ViewName, vue: string | null, path: string): Place {
  if (view === "Vue d'ensemble") return { active: "accueil", title: "Accueil" };
  if (view === "Profil") return { active: "compte", title: screenLabel(view) };
  if (OWN_SCREENS.includes(view)) return { active: "compte", title: screenLabel(view), back: pathForView("Profil") };
  const hidden = locate(user, view, vue) ? null : hiddenTab(view, vue);
  if (hidden) return { active: hidden.section.key, title: hidden.tab.label };
  // Une adresse mal écrite montre la première rubrique de l'écran : autant montrer aussi ses onglets.
  const found = locate(user, view, vue) ?? (vue !== null && !isSetting(view, vue) ? locate(user, view, null) : null);
  if (found) return { active: found.section.key, title: sectionName(found.section), section: found.section, tab: found.tab };
  const setting = settingAt(view, vue, path);
  if (setting) return { active: "reglages", title: setting.label, back: pathForView("Paramètres") };
  if (view === "Paramètres") return { active: "reglages", title: "Réglages" };
  return { active: "", title: screenLabel(view), back: "/" };
}

export function DashboardLayout({ user, view, path, detail, work, onRefresh, onOpenSync, children }: {
  user: User | null;
  /** L'écran affiché ; une fiche allume l'entrée de menu de sa liste. */
  view: ViewName;
  path: string;
  /** Une fiche (étudiant, classe, matière...) porte elle-même son titre et son retour. */
  detail: boolean;
  work: Work | null;
  onRefresh: () => void;
  onOpenSync: () => void;
  children: ReactNode;
}) {
  const content = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [back, setBack] = useState<HTMLElement | null>(null);
  const [help, setHelp] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const menu = useSideMenu(content);
  const search = useLocationSearch();
  const vue = new URLSearchParams(search).get("vue");
  const place = placeOf(user, view, vue, path);
  const home = view === "Vue d'ensemble";

  useEffect(() => {
    document.title = home ? "IPAIM | Système de Gestion Intégré" : `${place.title} · IPAIM`;
  }, [home, place.title]);
  // « Précédent » revient au même endroit de la liste.
  useEffect(() => {
    window.addEventListener("popstate", restorePosition);
    return () => window.removeEventListener("popstate", restorePosition);
  }, []);
  // Un nouvel écran apparaît en douceur, sans rien recalculer.
  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    body.current?.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" });
  }, [path, vue]);

  const refresh = () => {
    setSpinning(true);
    window.setTimeout(() => setSpinning(false), 700);
    onRefresh();
  };
  return (
    <div className="app-shell" data-menu={menu.reduced ? "reduced" : "open"} data-peek={menu.peek || undefined} data-narrow={menu.narrow || undefined} data-drawer={menu.drawer || undefined}>
      <SideMenu user={user} active={place.active} menu={menu} />
      <main className="content-area" ref={content}>
        <header className="bar">
          <button type="button" className="bar-button bar-menu" aria-label="Menu" onClick={menu.openDrawer}><Menu size={20} aria-hidden="true" /><span>Menu</span></button>
          <div className="bar-start" ref={setBack} />
          <GlobalSearch user={user} />
          <div className="bar-end">
            <OfflineSync onOpenPage={onOpenSync} />
            <button type="button" className={`bar-button bar-refresh ${spinning ? "spinning" : ""}`} onClick={refresh} title="Mettre à jour ce qui est affiché" aria-label="Mettre à jour ce qui est affiché"><RefreshCw size={18} aria-hidden="true" /></button>
            <button type="button" className="bar-button" aria-label="Aide" aria-expanded={help} onClick={() => setHelp(true)}><CircleHelp size={18} aria-hidden="true" /><span>Aide</span></button>
          </div>
        </header>
        <HowReminder />
        <PageChromeProvider value={{ slot, back, bare: !detail && !home }}>
          {home ? null : detail ? <h1 className="sr-only">{place.title}</h1> : (
            <div className="screen-head">
              <BackButton to={place.back ?? "/"} />
              <div className="screen-head-row">
                <h1>{place.title}</h1>
                <div className="screen-actions" ref={setSlot} />
              </div>
              {place.section && place.tab && <PageTabs label={place.section.label} tabs={place.section.tabs} current={place.tab} counts={(tab) => (work?.items ?? []).reduce((total, item) => (tab.waiting?.includes(item.key) ? total + item.count : total), 0)} />}
            </div>
          )}
          <div className="page-body" ref={body}>{children}</div>
        </PageChromeProvider>
      </main>
      {help && <HelpDrawer user={user} view={view} screen={place.tab?.label ?? place.title} onClose={() => setHelp(false)} />}
    </div>
  );
}
