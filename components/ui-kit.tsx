"use client";

import { CSSProperties, ReactNode, type RefObject, SetStateAction, createContext, useContext, useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ChevronDown, LoaderCircle, type LucideIcon, Printer, Search, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { MISSING_APP_FILE_MESSAGE, isMissingAppFile } from "@/lib/app-version";
import { placeName } from "@/lib/navigation";
import { LOCATION_EVENT, goBack, navigateTo, origin, parsePath, replaceAddress } from "@/lib/routes";
import { useBackCloses } from "@/lib/phone-back";
import { printAborted } from "@/lib/print-progress";
import { spacedNumber } from "@/lib/types";
import { momentText } from "@/lib/words";

// Briques communes à tous les écrans.

// ---------- Cadre de la page ----------

/** Le cadre écrit déjà le nom de l'écran : une page ordinaire n'y ajoute que ses boutons. */
type Chrome = { slot: HTMLElement | null; back: HTMLElement | null; bare: boolean };
const PageChrome = createContext<Chrome>({ slot: null, back: null, bare: false });
export const PageChromeProvider = PageChrome.Provider;

/** Les boutons principaux de l'écran, posés en haut à droite, à côté de son nom. */
export function PageActions({ children }: { children?: ReactNode }) {
  const { slot, bare } = useContext(PageChrome);
  if (!children) return null;
  if (bare) return slot ? createPortal(children, slot) : null;
  return <div className="page-intro-actions">{children}</div>;
}

/** « Imprimer cette liste ». Au téléphone, « Imprimer » suffit et tient à côté du bouton principal. */
export function PrintButton({ what, disabled, onClick }: { what: string; disabled?: boolean; onClick: () => void }) {
  return <button type="button" className="secondary-button" disabled={disabled} onClick={onClick}><Printer size={18} aria-hidden="true" /> <span>Imprimer<span className="wide-only"> {what}</span></span></button>;
}

// ---------- Adresse de l'écran ----------

const subscribeToLocation = (onChange: () => void) => {
  window.addEventListener("popstate", onChange);
  window.addEventListener(LOCATION_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(LOCATION_EVENT, onChange);
  };
};
export const useLocationSearch = () => useSyncExternalStore(subscribeToLocation, () => window.location.search, () => "");

/** L'onglet ouvert, gardé dans l'adresse (?vue=...) ; le premier permis quand rien n'est demandé.
    Dans une fiche (inside), changer d'onglet n'est pas une étape : « Retour » quitte la fiche. */
export function useSection<Key extends string>(keys: readonly Key[], inside = false): [Key, (key: Key) => void] {
  const asked = new URLSearchParams(useLocationSearch()).get("vue");
  const section = keys.includes(asked as Key) ? (asked as Key) : keys[0];
  return [section, (key) => (inside ? replaceAddress : navigateTo)(`${window.location.pathname}?vue=${key}`)];
}

/**
 * La flèche de retour, toujours en haut à gauche. Elle dit où elle ramène : l'écran d'où
 * l'on vient, sinon la liste. « onBack » revient d'une étape sans quitter l'écran.
 */
export function BackButton({ to, label, onBack }: { to: string; label?: string; onBack?: () => void }) {
  useLocationSearch();
  const { back } = useContext(PageChrome);
  const from = origin();
  const name = onBack ? "Étape d'avant" : !from || from.split("?")[0] === to.split("?")[0] ? label ?? placeName(to) : placeName(from);
  if (!back) return null;
  return createPortal(
    <button type="button" className="bar-back" title={`Revenir : ${name}`} aria-label={`Revenir : ${name}`} onClick={onBack ?? (() => goBack(to))}>
      <i aria-hidden="true"><ArrowLeft size={19} /></i> <span>{name}</span>
    </button>,
    back,
  );
}

/** Ouvre une fenêtre quand l'adresse le demande (?nouveau=1), puis nettoie l'adresse. */
export function useAutoOpen(name: string, open: (value: string) => void) {
  const asked = new URLSearchParams(useLocationSearch()).get(name);
  const here = () => (typeof window === "undefined" ? null : parsePath(window.location.pathname).view);
  const [view] = useState(here);
  const run = useEffectEvent((value: string) => {
    // L'écran qu'on quitte ne répond pas à une adresse écrite pour le suivant.
    if (here() !== view) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(name);
    replaceAddress(url.pathname + url.search);
    open(value);
  });
  useEffect(() => {
    if (asked !== null) run(asked);
  }, [asked]);
}

const rawMessage = (failure: unknown, fallback: string) => (failure instanceof Error ? failure.message : fallback);
export const messageOf = (failure: unknown, fallback = "Action impossible.") => {
  const text = rawMessage(failure, fallback);
  return isMissingAppFile(text) ? MISSING_APP_FILE_MESSAGE : text;
};

export const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export const dateTime = (value: string) => momentText(value, { day: "numeric", month: "short", year: "numeric" });

export const number = (value: number | string | null | undefined, digits = 2) =>
  value === null || value === undefined || value === "" ? "—" : spacedNumber(value, { minimumFractionDigits: 0, maximumFractionDigits: digits });

export const personName = (person?: { nom: string; prenom: string } | null) => (person ? `${person.nom} ${person.prenom}` : "—");

// Ce qui a déjà été lu pendant cette session : en revenant sur un écran, il
// s'affiche tout de suite, puis se met à jour sans rien effacer.
const loaded = new Map<string, unknown>();
const kept = new Map<string, unknown>();
export const forgetLoaded = () => { loaded.clear(); kept.clear(); };
/** Ce qu'une action vient de rendre remplace aussi la copie gardée : en revenant, rien d'ancien ne réapparaît. */
const replacing = <T,>(key: string | null, set: (value: T | null) => void) => (next: SetStateAction<T | null>) => {
  const current = ((key ? loaded.get(key) : undefined) as T | undefined) ?? null;
  const value = typeof next === "function" ? (next as (current: T | null) => T | null)(current) : next;
  if (key && value !== null) loaded.set(key, value);
  set(value);
};

/** Une recherche, un filtre ou une saisie en cours, retrouvés tels quels en revenant sur l'écran. */
export function useKept<T>(key: string, initial: T): [T, (value: T | ((current: T) => T)) => void] {
  const read = () => (kept.has(key) ? (kept.get(key) as T) : initial);
  const [value, setValue] = useState<T>(read);
  return [value, (next) => {
    const wanted = typeof next === "function" ? (next as (current: T) => T)(read()) : next;
    kept.set(key, wanted);
    setValue(wanted);
  }];
}

const KEPT_ON_DEVICE = /^\/(rh\/pointage\/enseignants(?=\?)|academique(?!\/creneaux)|scolarite|notes|etudiants|inscriptions|demandes-bourse|personnes|prospects|paiements|types-bourse|elements-requis|frais-scolarite\/inscriptions|depenses(?!\/compteurs)|finances\/(categories|fournisseurs|budget))(\/|\?|$)/;

// Lecture d'une ressource, rechargée à la demande ou quand l'en-tête demande une actualisation.
export function useLoad<T>(path: string | null, signal = 0) {
  const [data, setData] = useState<T | null>(() => (path ? (loaded.get(path) as T | undefined) ?? null : null));
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  // Ce qui est à l'écran reste en place pendant qu'on lit la suite : « pending » le dit.
  const [shown, setShown] = useState(path);
  useEffect(() => {
    if (!path) return;
    let active = true;
    // Les étudiants, les candidats, les notes et les cours du jour gardent une copie sur l'appareil ;
    // le personnel, la paie et la comptabilité se lisent toujours sur le serveur.
    void apiFetch<T>(path, { skipCache: !KEPT_ON_DEVICE.test(path) })
      .then((value) => {
        loaded.set(path, value);
        if (!active) return;
        setData(value);
        setShown(path);
        setError("");
      })
      .catch((failure) => {
        if (!active) return;
        setShown(path);
        setError(messageOf(failure, "Données indisponibles."));
      });
    return () => {
      active = false;
    };
  }, [path, signal, version]);
  return { data: path ? data : null, error, pending: Boolean(path) && shown !== path, reload: () => setVersion((current) => current + 1), setData: replacing<T>(path, setData) };
}

/** Ce qui est tapé, une fois la frappe finie : pour les listes où c'est le serveur qui cherche. */
export function useTyped(query: string, onChange?: () => void) {
  const text = query.trim();
  const [search, setSearch] = useState(text);
  const changed = useEffectEvent(() => onChange?.());
  useEffect(() => {
    if (text === search) return;
    const timer = window.setTimeout(() => { setSearch(text); changed(); }, 300);
    return () => window.clearTimeout(timer);
  }, [text, search]);
  return search;
}

/** Toute une liste du serveur, lue par pages de 100 : la même copie sert hors connexion. */
export function useAllPages<T>(resource: string | null, signal = 0) {
  const key = resource && `${resource}#tout`;
  const [rows, setRows] = useState<T[] | null>(() => (key ? (loaded.get(key) as T[] | undefined) ?? null : null));
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!resource || !key) return;
    let active = true;
    const read = (page: number) => apiFetch<{ data: T[]; meta: { totalPages: number } }>(`${resource}${resource.includes("?") ? "&" : "?"}page=${page}&limit=100`);
    void read(1)
      .then(async (first) => {
        const others = await Promise.all(Array.from({ length: Math.max(0, first.meta.totalPages - 1) }, (_, index) => read(index + 2)));
        const all = [first, ...others].flatMap((page) => page.data);
        loaded.set(key, all);
        if (!active) return;
        setRows(all);
        setError("");
      })
      .catch((failure) => {
        if (active) setError(messageOf(failure, "Liste indisponible."));
      });
    return () => {
      active = false;
    };
  }, [key, resource, signal, version]);
  return { rows: resource ? rows : null, error, reload: () => setVersion((current) => current + 1), setRows: replacing<T[]>(key, setRows) };
}

// Exécution d'une action avec état d'attente et message d'erreur.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async <T,>(action: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError("");
    try {
      return await action();
    } catch (failure) {
      setError(messageOf(failure));
      printAborted(rawMessage(failure, "Le document n'a pas pu être préparé."));
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

export const send = <T,>(path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body?: unknown, silent = false) =>
  apiFetch<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body), silent });

// Les fenêtres ouvertes, de la première à la dernière : celle qui s'ouvre par-dessus une
// autre montre la flèche, pour qu'on sache qu'on y revient.
let windows: string[] = [];
const windowListeners = new Set<() => void>();
const setWindows = (next: string[]) => { windows = next; windowListeners.forEach((listener) => listener()); };
const watchWindows = (listener: () => void) => { windowListeners.add(listener); return () => { windowListeners.delete(listener); }; };

/** Échap, ou « retour » sur un téléphone, ferme la fenêtre du dessus, jamais celles qui sont en dessous. */
export function useWindowClose(box: RefObject<HTMLElement | null>, onClose: () => void, onBack = onClose) {
  const close = useEffectEvent(onClose);
  useBackCloses(onBack);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const opened = document.querySelectorAll(".modal-backdrop");
      if (opened[opened.length - 1] === box.current?.parentElement) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [box]);
}

export function Modal({ title, wide, onClose, onBack, children }: { title: string; wide?: boolean; onClose: () => void; /** Dans une fenêtre en plusieurs étapes, la flèche ramène à celle d'avant. */ onBack?: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const id = useId();
  const above = useSyncExternalStore(watchWindows, () => windows.indexOf(id) > 0, () => false);
  useEffect(() => {
    setWindows([...windows, id]);
    return () => setWindows(windows.filter((item) => item !== id));
  }, [id]);
  const back = onBack ?? (above ? onClose : undefined);
  useWindowClose(box, onClose, onBack);
  return (
    <div className="modal-backdrop">
      <section ref={box} role="dialog" aria-modal="true" aria-label={title} className={`modal ${wide ? "expense-modal" : ""}`} onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          {back && <button type="button" className="modal-back" onClick={back} aria-label="Retour" title="Retour"><ArrowLeft size={19} aria-hidden="true" /></button>}
          <h3>{title}</h3>
          <button className="modal-close" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function FormActions({ busy, busyLabel = "Enregistrement…", disabled, label = "Enregistrer", danger, onCancel }: { busy: boolean; busyLabel?: string; disabled?: boolean; label?: string; danger?: boolean; onCancel: () => void }) {
  return (
    <div className="form-actions">
      <button type="button" className="secondary-button" onClick={onCancel}>
        Annuler
      </button>
      <button className={danger ? "danger-solid-button" : "primary-button compact"} disabled={busy || disabled}>
        {busy ? busyLabel : label}
      </button>
    </div>
  );
}

/** Le champ « Chercher » de toutes les listes. */
export function SearchBox({ value, onChange, onEnter, placeholder, autoFocus, near, busy }: { value: string; onChange: (value: string) => void; onEnter?: () => void; placeholder: string; autoFocus?: boolean; /** Rien ne s'écrit ainsi : la liste montre ce qui y ressemble. */ near?: boolean; /** Le serveur cherche encore. */ busy?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
    <div className="search-box" role="search">
      {busy ? <LoaderCircle className="turning" size={19} aria-hidden="true" /> : <Search size={19} aria-hidden="true" />}
      <input ref={input} type="search" autoFocus={autoFocus} value={value} placeholder={placeholder} aria-label={placeholder} onChange={(event) => onChange(event.target.value)} onKeyDown={onEnter && ((event) => { if (event.key === "Enter") { event.preventDefault(); onEnter(); } })} />
      {value && <button type="button" aria-label="Effacer la recherche" onClick={() => { onChange(""); input.current?.focus(); }}><X size={17} aria-hidden="true" /></button>}
    </div>
    {near && <p className="near-note" role="status">Rien ne s&apos;écrit exactement comme ça. Voici ce qui y ressemble.</p>}
    </>
  );
}

/** Des choix toujours visibles au-dessus d'une liste, avec leur nombre. */
export function Filters<T extends string>({ label, value, choices, onChange }: { label: string; value: T | ""; choices: ReadonlyArray<{ value: T; label: string; count?: number | null }>; onChange: (value: T) => void }) {
  const line = useRef<HTMLDivElement>(null);
  // Au téléphone la ligne glisse : le choix fait doit rester sous les yeux.
  useEffect(() => {
    const chosen = line.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!line.current || !chosen) return;
    const { scrollLeft, clientWidth } = line.current;
    if (chosen.offsetLeft < scrollLeft || chosen.offsetLeft + chosen.offsetWidth > scrollLeft + clientWidth) line.current.scrollTo({ left: chosen.offsetLeft - 48 });
  }, [value]);
  return (
    <div className="pill-choices" role="radiogroup" aria-label={label} ref={line}>
      {choices.map((choice) => <button key={choice.value} type="button" role="radio" aria-checked={value === choice.value} onClick={() => onChange(choice.value)}>{choice.label}{choice.count !== undefined && choice.count !== null && <b>{choice.count}</b>}</button>)}
    </div>
  );
}

/** Un choix court, entièrement visible : un seul toucher suffit. */
export function PillChoice<T extends string>({ label, value, choices, onChange }: { label: string; value: T | ""; choices: Array<{ value: T; label: string; detail?: string }>; onChange: (value: T) => void }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="pill-choices" role="radiogroup" aria-label={label}>
        {choices.map((choice) => (
          <button key={choice.value} type="button" role="radio" aria-checked={value === choice.value} onClick={() => onChange(choice.value)}>
            {choice.label}
            {choice.detail && <small>{choice.detail}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

export type MenuAction = { label: string; hint?: string; icon: LucideIcon; onClick: () => void; danger?: boolean };

/** Les actions moins fréquentes, rangées derrière un seul bouton ; chacune dit ce qu'elle fait. */
export function ActionMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
  // Du côté où il y a de la place : au bas d'une fenêtre, le menu s'ouvre vers le haut.
  const [open, setOpen] = useState<{ up: boolean; room: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const toggle = () => {
    const button = root.current?.getBoundingClientRect();
    if (open || !button) return setOpen(null);
    const frame = root.current!.closest(".modal")?.getBoundingClientRect();
    const below = Math.min(window.innerHeight, frame?.bottom ?? Infinity) - button.bottom - 14;
    const above = button.top - Math.max(0, frame?.top ?? 0) - 14;
    const up = below < 24 + actions.length * 66 && above > below;
    setOpen({ up, room: Math.max(150, up ? above : below) });
  };
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  useBackCloses(() => setOpen(null), Boolean(open));
  if (!actions.length) return null;
  return (
    <div className="action-menu" ref={root}>
      <button type="button" className="secondary-button" aria-haspopup="menu" aria-expanded={Boolean(open)} onClick={toggle}>
        {label} <ChevronDown size={17} aria-hidden="true" />
      </button>
      {open && (
        <>
          <button type="button" className="action-menu-scrim" aria-label="Fermer" tabIndex={-1} onClick={() => setOpen(null)} />
          <div className={open.up ? "action-menu-list up" : "action-menu-list"} style={{ "--room": `${open.room}px` } as CSSProperties} role="menu" aria-label={label}>
            {actions.map((action) => (
              <button key={action.label} type="button" role="menuitem" className={action.danger ? "danger" : undefined} onClick={() => { setOpen(null); action.onClick(); }}>
                <action.icon size={19} aria-hidden="true" />
                <span><strong>{action.label}</strong>{action.hint && <small>{action.hint}</small>}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Des renseignements à lire : un intitulé, une valeur. Une valeur vide n'est pas montrée. */
export function Facts({ items }: { items: Array<[string, ReactNode]> }) {
  const filled = items.filter(([, value]) => value !== null && value !== undefined && value !== "" && value !== false);
  if (!filled.length) return null;
  return <dl className="facts">{filled.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

// Squelettes de chargement : la forme du contenu attendu, qui pulse en attendant.
const SKELETON_WIDTHS = ["72%", "54%", "86%", "40%", "64%", "48%"];

export function LoadingBlock({ lines = 4, compact }: { lines?: number; compact?: boolean }) {
  return (
    <div className={`skeleton-block${compact ? " compact" : ""}`} role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>
      {Array.from({ length: lines }, (_, index) => <span className="skeleton-bar" key={index} aria-hidden="true" style={{ width: SKELETON_WIDTHS[index % SKELETON_WIDTHS.length] }} />)}
    </div>
  );
}

// Champs d'un formulaire tenus dans un seul objet.
export function useForm<T extends Record<string, string | boolean>>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const bind = (key: keyof T) => ({
    value: values[key] as string,
    onChange: (event: { target: { value: string } }) => setValues((current) => ({ ...current, [key]: event.target.value })),
  });
  const check = (key: keyof T) => ({
    checked: values[key] as boolean,
    onChange: (event: { target: { checked: boolean } }) => setValues((current) => ({ ...current, [key]: event.target.checked })),
  });
  return { values, setValues, bind, check };
}

export function PageBar({ page, pageCount, total, noun, onPage }: { page: number; pageCount: number; total: number; noun: string; onPage: (page: number) => void }) {
  if (pageCount <= 1) return null;
  return (
    <div className="pagination-bar">
      <span>Page {page} sur {pageCount} · {total} {noun}</span>
      <div className="pagination-actions">
        <button className="outline-button small" disabled={page <= 1} onClick={() => onPage(page - 1)}>Précédente</button>
        <button className="outline-button small" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>Suivante</button>
      </div>
    </div>
  );
}
