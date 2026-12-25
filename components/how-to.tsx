"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ChevronRight, Lightbulb } from "lucide-react";
import type { HowTo } from "@/lib/how-to";
import { LOCATION_EVENT } from "@/lib/routes";
import { openTask } from "@/lib/tasks";
import { TEACHER_SPACE } from "@/lib/teacher-space";

// « Comment faire ? », montré de la même façon dans l'assistant, l'aide et le guide.

/** Quoi toucher, dans l'ordre. Une seule phrase n'a pas besoin d'un numéro. */
export const HowSteps = ({ steps }: { steps: string[] }) => (steps.length > 1 ? <ol className="help-steps">{steps.map((step) => <li key={step}>{step}</li>)}</ol> : <p>{steps[0]}</p>);

/** Le bouton qui mène au bon endroit ; quand il reste à faire ensuite, l'explication suit. */
export function HowButton({ item, main, onGo }: { item: HowTo; main?: boolean; onGo?: () => void }) {
  if (!item.path) return null;
  const look = main ? "primary-button compact" : "outline-button";
  const label = <>{item.button ?? "Ouvrir"} <ChevronRight size={17} aria-hidden="true" /></>;
  if (item.path === TEACHER_SPACE) return <Link className={look} href={TEACHER_SPACE}>{label}</Link>;
  return <button type="button" className={look} onClick={() => { onGo?.(); follow(item.follow ? item : null); openTask({ path: item.path! }); }}>{label}</button>;
}

/** Une ligne à ouvrir : la question, puis comment faire. */
export function HowEntry({ item, open, onGo }: { item: HowTo; open?: boolean; onGo?: () => void }) {
  return (
    <details className="guide-entry" open={open}>
      <summary><strong>{item.title}</strong>{item.hint && <small>{item.hint}</small>}</summary>
      <HowSteps steps={item.steps} />
      <HowButton item={item} onGo={onGo} />
    </details>
  );
}

// ---------- L'explication qui suit ----------

// On lit « ouvrez sa fiche, puis… », on touche le bouton, et l'explication n'est
// plus là : elle reste donc en haut de l'écran le temps d'arriver au bon endroit.
const FAR = 3;
let followed: { item: HowTo; screens: number; path: string } | null = null;
const readers = new Set<() => void>();
const tell = () => readers.forEach((reader) => reader());
function follow(item: HowTo | null) {
  followed = item && { item, screens: 0, path: window.location.pathname };
  tell();
}
/** À l'accueil, à l'assistant, ou trop loin : la chose est faite, ou l'on fait autre chose. */
function moved() {
  if (!followed || window.location.pathname === followed.path) return;
  const { pathname } = window.location;
  followed = pathname === "/" || pathname === "/assistant" || followed.screens >= FAR ? null : { ...followed, path: pathname, screens: followed.screens + 1 };
  tell();
}
function watch(reader: () => void) {
  readers.add(reader);
  window.addEventListener("popstate", moved);
  window.addEventListener(LOCATION_EVENT, moved);
  return () => {
    readers.delete(reader);
    window.removeEventListener("popstate", moved);
    window.removeEventListener(LOCATION_EVENT, moved);
  };
}

export function HowReminder() {
  const item = useSyncExternalStore(watch, () => followed?.item ?? null, () => null);
  if (!item) return null;
  return (
    <aside className="how-reminder" aria-label="Comment faire">
      <Lightbulb size={20} aria-hidden="true" />
      <p><strong>{item.title}</strong> {item.steps.join(" ")}</p>
      <button type="button" className="link-button" onClick={() => follow(null)}>C&apos;est fait</button>
    </aside>
  );
}
