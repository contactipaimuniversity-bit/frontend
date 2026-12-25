"use client";

import { ReactNode, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import { LoadingBlock } from "@/components/ui-kit";
import { Remark, StudentRow, remarksOf } from "@/lib/students";

// La liste, la même partout : une ligne par personne, son nom, une précision et
// ce qu'il y a à remarquer. Un clic sur la ligne fait la suite.

const STEP = 40;

export type Choice = { chosen: ReadonlySet<string>; onChange: (chosen: Set<string>) => void };
export type ListItem<T> = { key: string; /** L'heure ou la date, à la place des initiales. */ lead?: string; /** Une petite photo à leur place ; vide, un cadre gris. */ picture?: string | null; name: string; detail?: ReactNode; side?: string | null; marks?: Remark[]; /** Une somme, alignée au bout de la ligne. */ amount?: string; row: T };

export function Marks({ marks }: { marks: Remark[] }) {
  return <span className="list-marks">{marks.map((mark) => <em key={mark.text} className={`mark ${mark.tone}`}>{mark.text}</em>)}</span>;
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("");

export function ListRows<T>({ items, choice, onOpen, empty, tail, step = STEP, faces = true }: {
  /** Vide tant que la liste se charge. */
  items: ListItem<T>[] | null;
  choice?: Choice;
  onOpen?: (row: T) => void;
  empty: ReactNode;
  /** Un bouton propre à l'écran, au bout de la ligne. */
  tail?: (row: T) => ReactNode;
  step?: number;
  faces?: boolean;
}) {
  const [shown, setShown] = useState(step);
  if (!items) return <LoadingBlock lines={8} />;
  if (!items.length) return <div className="list-empty">{empty}</div>;
  // Une seule ligne de plus se montre aussitôt : le bouton prendrait la même place.
  const visible = items.length - shown > 1 ? items.slice(0, shown) : items;
  // La classe reste à la même place d'une ligne à l'autre, qu'il y ait ou non quelque chose à remarquer.
  const aligned = items.some((item) => item.side !== undefined) && items.some((item) => item.marks?.length);
  const allChosen = choice ? items.every((item) => choice.chosen.has(item.key)) : false;
  const toggle = (key: string) => {
    if (!choice) return;
    const next = new Set(choice.chosen);
    if (!next.delete(key)) next.add(key);
    choice.onChange(next);
  };
  return (
    <div className={aligned ? "list aligned" : "list"}>
      {choice && (
        <label className="list-all">
          <input type="checkbox" checked={allChosen} onChange={() => choice.onChange(allChosen ? new Set() : new Set(items.map((item) => item.key)))} />
          {allChosen ? "Ne rien cocher" : `Tout cocher (${items.length})`}
        </label>
      )}
      <ul className="list-rows">
        {visible.map((item) => {
          const checked = choice?.chosen.has(item.key) ?? false;
          const content = (
            <>
              {item.picture !== undefined ? <span className="list-picture" style={item.picture ? { backgroundImage: `url("${item.picture}")` } : undefined} /> : item.lead !== undefined ? <span className="list-lead">{item.lead}</span> : faces && <span className="list-face" aria-hidden="true">{initials(item.name)}</span>}
              <span className="list-name"><strong>{item.name}</strong>{item.detail && <small>{item.detail}</small>}</span>
              {item.side !== undefined && <span className="list-class">{item.side}</span>}
              {(item.marks || aligned) && <Marks marks={item.marks ?? []} />}
              {item.amount !== undefined && <b className="list-amount">{item.amount}</b>}
            </>
          );
          const extra = tail?.(item.row);
          return (
            <li key={item.key} className="list-row" data-chosen={checked || undefined}>
              {choice && <label className="list-check"><input type="checkbox" checked={checked} onChange={() => toggle(item.key)} aria-label={`Cocher ${item.name}`} /></label>}
              {onOpen ? <button type="button" className="list-open" onClick={() => onOpen(item.row)}>{content}{!extra && <ChevronRight size={19} aria-hidden="true" />}</button> : <div className="list-open">{content}</div>}
              {extra}
            </li>
          );
        })}
      </ul>
      {items.length > visible.length && <button type="button" className="list-more" onClick={() => setShown(shown + step * 3)}>Voir les {items.length - shown} autres</button>}
    </div>
  );
}

/** Les étudiants : nom, matricule, classe, et ce qui demande de l'attention. */
export function StudentRows({ rows, marks = remarksOf, detail, showClass = true, ...list }: {
  rows: StudentRow[] | null;
  /** Ce qu'il y a à remarquer sur chaque ligne ; par défaut l'argent dû, la classe et les pièces. */
  marks?: (row: StudentRow) => Remark[];
  /** Sous le nom ; par défaut le matricule. */
  detail?: (row: StudentRow) => string;
  showClass?: boolean;
  choice?: Choice;
  onOpen: (row: StudentRow) => void;
  empty: ReactNode;
  tail?: (row: StudentRow) => ReactNode;
}) {
  const items = rows?.map((row): ListItem<StudentRow> => ({
    key: row.inscriptionId,
    name: `${row.nom} ${row.prenom}`,
    detail: detail?.(row) ?? row.matricule ?? "Pas encore de matricule",
    ...(showClass ? { side: row.classe?.nom ?? `${row.niveau} · ${row.filiere}` } : {}),
    marks: row._offline ? [{ text: "Pas encore envoyé", tone: "wait" }] : marks(row),
    row,
  })) ?? null;
  return <ListRows items={items} {...list} />;
}

/** Ce qu'on peut faire avec les lignes cochées ; la barre n'apparaît qu'à ce moment-là. */
export function ChosenBar({ count, noun, onClear, children }: { count: number; noun: [string, string]; onClear: () => void; children: ReactNode }) {
  if (!count) return null;
  return (
    <div className="chosen-bar" role="region" aria-label="Avec les lignes cochées">
      <strong>{count} {count > 1 ? noun[1] : noun[0]}</strong>
      <span>{children}</span>
      <button type="button" className="chosen-clear" aria-label="Ne plus rien cocher" onClick={onClear}><X size={19} aria-hidden="true" /></button>
    </div>
  );
}
