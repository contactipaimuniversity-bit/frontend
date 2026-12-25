"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { NavTab, pathForTab } from "@/lib/navigation";
import { useBackCloses } from "@/lib/phone-back";
import { navigateTo } from "@/lib/routes";

const keyOf = (tab: NavTab) => `${tab.view}|${tab.vue ?? ""}`;

// Les écrans d'un même sujet, côte à côte. Les moins utilisés attendent derrière « Plus ».
export function PageTabs({ label, tabs, current, counts }: { label: string; tabs: NavTab[]; current: NavTab; counts: (tab: NavTab) => number }) {
  const main = tabs.filter((tab) => !tab.more);
  // L'écran ouvert depuis « Plus » se montre comme les autres, tant qu'on y est.
  const shown = current.more ? [...main, current] : main;
  const hidden = tabs.filter((tab) => tab.more && keyOf(tab) !== keyOf(current));
  const bar = useRef<HTMLElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  // Le trait glisse sous l'onglet ouvert.
  useLayoutEffect(() => {
    const place = () => {
      const tab = bar.current?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!tab || !line.current) return;
      line.current.style.transition = placed.current ? "" : "none";
      line.current.style.transform = `translateX(${tab.offsetLeft}px) scaleX(${tab.offsetWidth / 100})`;
      placed.current = true;
    };
    place();
    bar.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    const watcher = new ResizeObserver(place);
    if (bar.current) watcher.observe(bar.current);
    return () => watcher.disconnect();
  }, [current, shown.length]);

  if (tabs.length < 2) return null;
  return (
    <div className="page-tabs">
      <nav className="page-tabs-list" aria-label={label} ref={bar}>
        {shown.map((tab) => {
          const count = counts(tab);
          return (
            <button key={keyOf(tab)} type="button" className="page-tab" aria-current={keyOf(tab) === keyOf(current) ? "page" : undefined} onClick={() => navigateTo(pathForTab(tab))}>
              {tab.label}
              {count > 0 && <span className="page-tab-count" aria-label={`${count} en attente`}>{count > 99 ? "99+" : count}</span>}
            </button>
          );
        })}
        <span className="page-tabs-line" ref={line} aria-hidden="true" />
      </nav>
      {hidden.length > 0 && <MoreTabs tabs={hidden} />}
    </div>
  );
}

function MoreTabs({ tabs }: { tabs: NavTab[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // « Plus » est parfois près du bord gauche : la liste se décale alors, pour se lire en entier.
  useLayoutEffect(() => {
    const area = box.current?.closest(".content-area");
    if (!open || !area || !list.current) return;
    const missing = area.getBoundingClientRect().left + 12 - list.current.getBoundingClientRect().left;
    if (missing > 0) list.current.style.right = `${-missing}px`;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  useBackCloses(() => setOpen(false), open);
  return (
    <div className="more-tabs" ref={box}>
      <button type="button" className="page-tab" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>Plus <ChevronDown size={16} aria-hidden="true" /></button>
      {open && (
        <div className="more-tabs-list" role="menu" ref={list}>
          {tabs.map((tab) => (
            <button key={keyOf(tab)} type="button" role="menuitem" onClick={() => { setOpen(false); navigateTo(pathForTab(tab)); }}>
              <strong>{tab.label}</strong>
              <small>{tab.hint}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
