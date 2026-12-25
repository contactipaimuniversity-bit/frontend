"use client";

import { useState } from "react";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, LoadingBlock, Modal, messageOf, send, useLoad } from "@/components/ui-kit";
import { screenLabel } from "@/lib/navigation";
import { dayText, localDay } from "@/lib/periods";
import { navigateTo } from "@/lib/routes";
import { ViewName } from "@/lib/types";

// Ce que les collègues ont écrit depuis « Aide » : un problème, une idée.

type Suggestion = {
  id: string;
  page: string;
  ecran: string;
  contenu: string;
  auteurNom: string;
  creeLe: string;
  lueLe: string | null;
};
type Suggestions = { data: Suggestion[]; nonLues: number };

const when = (value: string) => (localDay(value) === localDay() ? "Aujourd'hui" : dayText(localDay(value), { day: "numeric", month: "long" }));

export function SuggestionsPage({ refreshSignal }: { refreshSignal: number }) {
  const { data, error, setData } = useLoad<Suggestions>("/suggestions", refreshSignal);
  const [open, setOpen] = useState<Suggestion | null>(null);
  const [readError, setReadError] = useState("");
  const read = (item: Suggestion) => {
    setOpen(item);
    setReadError("");
    if (item.lueLe) return;
    void send<Suggestion>(`/suggestions/${item.id}/lue`, "PATCH", undefined, true)
      .then((updated) => setData((current) => current && { data: current.data.map((entry) => (entry.id === item.id ? { ...entry, lueLe: updated.lueLe } : entry)), nonLues: Math.max(0, current.nonLues - 1) }))
      .catch((failure) => setReadError(messageOf(failure)));
  };
  const rows = (items: Suggestion[]) => items.map((item): ListItem<Suggestion> => ({
    key: item.id,
    name: item.auteurNom,
    detail: item.contenu,
    side: when(item.creeLe),
    row: item,
  }));
  const fresh = data?.data.filter((item) => !item.lueLe) ?? [];
  const seen = data?.data.filter((item) => item.lueLe) ?? [];
  return (
    <div className="content-scroll">
      {error && <p className="notice warn">{error}</p>}
      {!data && !error && <LoadingBlock lines={6} />}
      {data && !data.data.length && <div className="list-empty"><p>Rien pour l&apos;instant. Vos collègues peuvent vous écrire depuis « Aide », en haut de chaque écran.</p></div>}
      {fresh.length > 0 && <section className="list-group"><h2>Pas encore lues <b>{fresh.length}</b></h2><ListRows items={rows(fresh)} onOpen={read} empty={null} /></section>}
      {seen.length > 0 && <section className="list-group"><h2>Déjà lues <b>{seen.length}</b></h2><ListRows items={rows(seen)} onOpen={read} empty={null} /></section>}
      {open && (
        <Modal title={open.auteurNom} onClose={() => setOpen(null)}>
          <p className="long-text">{open.contenu}</p>
          <Facts items={[["Écrit", when(open.creeLe)], ["Depuis l'écran", screenLabel(open.ecran as ViewName)]]} />
          {readError && <p className="form-error" role="alert">{readError}</p>}
          <div className="form-actions">
            <button type="button" className="secondary-button" onClick={() => navigateTo(open.page)}>Aller voir cet écran</button>
            <button type="button" className="primary-button compact" onClick={() => setOpen(null)}>Fermer</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
