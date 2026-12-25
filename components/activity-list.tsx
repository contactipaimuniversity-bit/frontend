"use client";

import { ReactNode, useState } from "react";
import { AuditChange, ChangesTable, ValuesList, auditDateTime } from "@/components/audit-values";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, Modal } from "@/components/ui-kit";
import { RecordLink, recordPlace } from "@/lib/records";
import { navigateTo } from "@/lib/routes";
import { Remark } from "@/lib/students";
import { User, formatMoney } from "@/lib/types";

// Ce que chacun a fait : une ligne par chose faite, dite avec les mots des
// écrans. On touche une ligne pour voir le détail et ouvrir la fiche.

export type Activity = {
  id: string;
  date: string;
  /** « Paiement encaissé », « Notes mises ». */
  action: string;
  /** De qui, de quoi il s'agit. */
  nom: string | null;
  detail: string | null;
  utilisateur: string | null;
  categorie: string;
  montant: number | null;
  fiche: RecordLink | null;
  /** La même chose faite plusieurs fois de suite sur la même fiche. */
  fois: number;
  modifications: AuditChange[];
  valeurs: unknown;
  supprime: unknown;
  /** Pourquoi le système a refusé. */
  refus?: string | null;
};

export const timeOf = (value: string) => new Date(value).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

export function ActivityList({ user, items, empty, lead = (item) => timeOf(item.date), alone, step = 60, more }: {
  user: User | null;
  /** Vide tant que la liste se charge. */
  items: Activity[] | null;
  empty: ReactNode;
  lead?: (item: Activity) => string;
  /** Toutes les lignes sont de la même personne : son nom ne se répète pas. */
  alone?: boolean;
  /** Combien de lignes avant « Voir les autres ». */
  step?: number;
  /** Ce que l'écran ajoute au détail d'une ligne. */
  more?: (item: Activity) => ReactNode;
}) {
  const [open, setOpen] = useState<Activity | null>(null);
  const rows = items?.map((item): ListItem<Activity> => {
    const marks: Remark[] = item.refus !== undefined && item.refus !== null ? [{ text: "Refusé", tone: "bad" }] : [];
    return {
      key: item.id,
      lead: lead(item),
      name: item.fois > 1 ? `${item.action} (${item.fois} fois)` : item.action,
      detail: [item.nom, item.detail].filter(Boolean).join(" · ") || null,
      side: alone ? null : item.utilisateur ?? "Le système",
      marks,
      amount: item.montant ? formatMoney(item.montant) : "",
      row: item,
    };
  }) ?? null;
  return (
    <>
      <ListRows items={rows} onOpen={setOpen} empty={empty} faces={false} step={step} />
      {open && <ActivityWindow user={user} item={open} more={more?.(open)} onClose={() => setOpen(null)} />}
    </>
  );
}

function ActivityWindow({ user, item, more, onClose }: { user: User | null; item: Activity; more?: ReactNode; onClose: () => void }) {
  const place = recordPlace(user, item.fiche);
  const about = [item.nom, item.detail].filter(Boolean).join(" · ");
  return (
    <Modal wide title={item.refus ? `Refusé : ${item.action.charAt(0).toLowerCase()}${item.action.slice(1)}` : item.action} onClose={onClose}>
      {item.refus && <p className="notice warn"><span>{item.refus}</span></p>}
      <Facts items={[
        ...(about ? [["Pour", about] as [string, ReactNode]] : []),
        ...(item.montant ? [["Montant", formatMoney(item.montant)] as [string, ReactNode]] : []),
        [item.refus ? "Demandé par" : "Fait par", item.utilisateur ?? "Le système"],
        [item.fois > 1 ? "La dernière fois" : "Quand", `${auditDateTime(item.date)}${item.fois > 1 ? ` (${item.fois} fois ce jour-là)` : ""}`],
      ]} />
      <ChangesTable changes={item.modifications} />
      {!item.modifications.length && <ValuesList title="Ce qui a été écrit" values={item.valeurs} />}
      <ValuesList title="Ce qui a été supprimé" values={item.supprime} />
      {more}
      <div className="form-actions">
        <button type="button" className={place ? "secondary-button" : "primary-button compact"} onClick={onClose}>Fermer</button>
        {place && <button type="button" className="primary-button compact" onClick={() => navigateTo(place.path)}>{place.label}</button>}
      </div>
    </Modal>
  );
}
