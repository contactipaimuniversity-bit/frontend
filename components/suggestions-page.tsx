"use client";

import { useState } from "react";
import { ArrowUpRight, Inbox, MessageSquareText } from "lucide-react";
import { Tabs, dateTime, messageOf, send, useLoad } from "@/components/ui-kit";
import { navigateTo } from "@/lib/routes";

type Suggestion = {
  id: string;
  page: string;
  ecran: string;
  contenu: string;
  auteurNom: string;
  creeLe: string;
  lueLe: string | null;
};
type SuggestionList = { data: Suggestion[]; nonLues: number };

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";

// Boîte de réception des suggestions de l'équipe : la liste à gauche, la lecture à droite.
export function SuggestionsPage({ refreshSignal }: { refreshSignal: number }) {
  const { data, error, setData } = useLoad<SuggestionList>("/suggestions", refreshSignal);
  const [filter, setFilter] = useState<"toutes" | "non-lues">("toutes");
  const [screen, setScreen] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [readError, setReadError] = useState("");

  const all = data?.data ?? [];
  const screens = [...new Set(all.map((item) => item.ecran))].sort((a, b) => a.localeCompare(b, "fr"));
  const shown = all.filter((item) => (filter === "toutes" || !item.lueLe) && (!screen || item.ecran === screen));
  const selected = all.find((item) => item.id === selectedId) ?? null;

  const open = (item: Suggestion) => {
    setSelectedId(item.id);
    setReadError("");
    if (item.lueLe) return;
    void send<Suggestion>(`/suggestions/${item.id}/lue`, "PATCH", undefined, true)
      .then((updated) =>
        setData((current) =>
          current
            ? { data: current.data.map((entry) => (entry.id === item.id ? { ...entry, lueLe: updated.lueLe } : entry)), nonLues: Math.max(0, current.nonLues - 1) }
            : current,
        ),
      )
      .catch((failure) => setReadError(messageOf(failure)));
  };

  return (
    <section className="suggestions-page">
      <div className="suggestions-toolbar">
        <Tabs label="Filtrer les suggestions" value={filter} onChange={setFilter} tabs={[["toutes", `Toutes (${all.length})`], ["non-lues", `Non lues (${data?.nonLues ?? 0})`]]} />
        <label className="suggestions-screen">
          <span className="sr-only">Page concernée</span>
          <select value={screen} onChange={(event) => setScreen(event.target.value)}>
            <option value="">Toutes les pages</option>
            {screens.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      </div>
      {error && <p className="form-error">{error}</p>}
      <div className="suggestions-inbox">
        <ul className="suggestions-list" aria-label="Suggestions reçues">
          {!data && !error && <li className="suggestions-empty">Chargement…</li>}
          {data && shown.length === 0 && (
            <li className="suggestions-empty">
              <Inbox size={22} aria-hidden="true" />
              {all.length === 0 ? "Aucune suggestion reçue pour l'instant." : "Aucune suggestion ne correspond à ce filtre."}
            </li>
          )}
          {shown.map((item) => (
            <li key={item.id}>
              <button type="button" className={`suggestion-row ${item.lueLe ? "" : "unread"} ${item.id === selectedId ? "active" : ""}`} aria-current={item.id === selectedId ? "true" : undefined} onClick={() => open(item)}>
                <span className="suggestion-avatar" aria-hidden="true">{initials(item.auteurNom)}</span>
                <span className="suggestion-row-text">
                  <span className="suggestion-row-top">
                    <strong>{item.auteurNom}</strong>
                    <time dateTime={item.creeLe}>{dateTime(item.creeLe)}</time>
                  </span>
                  <span className="suggestion-row-screen">{item.ecran}</span>
                  <span className="suggestion-row-excerpt">{item.contenu}</span>
                </span>
                {!item.lueLe && <span className="suggestion-dot" aria-label="Non lue" />}
              </button>
            </li>
          ))}
        </ul>
        <article className="suggestion-reader" aria-live="polite">
          {selected ? (
            <>
              <header>
                <span className="suggestion-avatar large" aria-hidden="true">{initials(selected.auteurNom)}</span>
                <div>
                  <h3>{selected.auteurNom}</h3>
                  <p>{dateTime(selected.creeLe)} · page « {selected.ecran} »</p>
                </div>
              </header>
              <p className="suggestion-body">{selected.contenu}</p>
              {readError && <p className="form-error">{readError}</p>}
              <footer>
                <button type="button" className="secondary-button" onClick={() => navigateTo(selected.page)}>
                  Ouvrir la page concernée <ArrowUpRight size={16} aria-hidden="true" />
                </button>
                {selected.lueLe && <small>Lue le {dateTime(selected.lueLe)}</small>}
              </footer>
            </>
          ) : (
            <div className="suggestion-reader-empty">
              <MessageSquareText size={30} aria-hidden="true" />
              <p>Choisissez une suggestion pour la lire.</p>
            </div>
          )}
        </article>
      </div>
    </section>
  );
}
