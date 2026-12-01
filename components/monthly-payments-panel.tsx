"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Badge, Empty, PageBar, Panel, downloadPdf, useLoad, usePaged } from "@/components/ui-kit";
import { navigateTo, pathForDossier } from "@/lib/routes";
import { matchLevel } from "@/lib/search-match";
import { formatMoney } from "@/lib/types";

type Status = "PAYE" | "PARTIEL" | "NON_PAYE" | "RIEN_A_PAYER";
type Month = { id: string; libelle: string; dateLimite: string };
type Line = { inscriptionId: string; niveau: string; filiere: string; pole?: string | null; poleOrdre?: number | null; personne: { id: string; nom: string; prenom: string; matricule: string | null; telephone: string | null; tuteurTelephone: string | null }; attendu: number; paye: number; reste: number; moisNonSoldes: string[]; statut: Status };
export type MonthlyFollowUp = { mois: Month | null; calendrier: Month[]; depasse: boolean; payes: number; nonPayes: number; rienAPayer: number; resteTotal: number; etudiants: Line[] };

const LABELS: Record<Status, [string, "ok" | "bad" | "off"]> = { PAYE: ["Payé", "ok"], PARTIEL: ["Payé en partie", "bad"], NON_PAYE: ["Non payé", "bad"], RIEN_A_PAYER: ["Rien à payer", "off"] };
const NO_POLE = "Sans pôle";
const isLate = (status: Status) => status === "NON_PAYE" || status === "PARTIEL";
const deadline = (month: Month) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" }).format(new Date(month.dateLimite));

/** Phrase d'alerte : avant la date limite, puis une fois dépassée. */
export function monthlyAlert(data: Pick<MonthlyFollowUp, "mois" | "depasse" | "nonPayes" | "resteTotal">) {
  if (!data.nonPayes || !data.mois) return null;
  return data.depasse
    ? `${data.nonPayes} étudiant(s) n'ont pas payé ${data.mois.libelle}, dû avant le ${deadline(data.mois)} : ${formatMoney(data.resteTotal)} à recouvrer.`
    : `${data.nonPayes} étudiant(s) doivent payer ${data.mois.libelle} avant le ${deadline(data.mois)} : ${formatMoney(data.resteTotal)} attendus.`;
}

// Qui a payé (vert) et qui n'a pas payé (rouge) la scolarité du mois.
export function MonthlyPaymentsPanel({ refreshSignal }: { refreshSignal: number }) {
  const [month, setMonth] = useState("");
  const [filter, setFilter] = useState<"" | "late" | "paid">("");
  const [search, setSearch] = useState("");
  const follow = useLoad<MonthlyFollowUp>(`/rapports/mensualites${month ? `?mois=${month}` : ""}`, refreshSignal);
  const data = follow.data;
  const [pole, setPole] = useState("");
  const [level, setLevel] = useState("");
  const all = data?.etudiants ?? [];
  // Étudiants du pôle et du niveau choisis : les chiffres affichés portent sur eux.
  const poleOf = (item: Line) => item.pole ?? NO_POLE;
  const poles = [...new Map(all.map((item) => [poleOf(item), item.poleOrdre ?? Infinity])).entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], "fr")).map(([name]) => name);
  const levels = [...new Set(all.map((item) => item.niveau))].sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  const group = all.filter((item) => (!pole || poleOf(item) === pole) && (!level || item.niveau === level));
  const paidCount = group.filter((item) => item.statut === "PAYE").length;
  const lateCount = group.filter((item) => isLate(item.statut)).length;
  const groupLabel = [pole, level].filter(Boolean).join(" · ");
  const shown = group.filter((item) => (filter === "late" ? isLate(item.statut) : filter === "paid" ? item.statut === "PAYE" : true) && matchLevel(search, item.personne.nom, item.personne.prenom, item.personne.matricule, item.personne.telephone, item.filiere, item.niveau) > 0);
  const paged = usePaged(shown, 30);
  const change = (next: () => void) => { paged.setPage(1); next(); };
  const alert = data && monthlyAlert({ ...data, nonPayes: lateCount, resteTotal: group.reduce((total, item) => total + item.reste, 0) });
  const print = () =>
    data &&
    downloadPdf("paiements-du-mois.pdf", `Scolarité · ${data.mois?.libelle ?? ""}`, `${groupLabel ? `${groupLabel} · ` : ""}${paidCount} payé(s) · ${lateCount} non payé(s)${data.mois ? ` · à payer avant le ${deadline(data.mois)}` : ""}`, [
      ["N°", "Nom et prénom", "Matricule", "Classe", "Téléphone", "Tél. tuteur", "Payé", "Reste", "Situation"],
      ...shown.map((item, index) => [index + 1, `${item.personne.nom} ${item.personne.prenom}`, item.personne.matricule, `${item.niveau} ${item.filiere}`, item.personne.telephone, item.personne.tuteurTelephone, formatMoney(item.paye), formatMoney(item.reste), LABELS[item.statut][0]]),
    ]);
  return (
    <>
      {alert && <p className={`payment-alert ${data?.depasse ? "is-late" : ""}`} role="status">{alert}</p>}
      <Panel
        eyebrow="Scolarité du mois"
        title={data ? <>{data.mois?.libelle ?? "Aucun mois au calendrier"} <span className="paid-count">{paidCount} payé(s)</span> <span className="unpaid-count">{lateCount} non payé(s)</span></> : "Chargement…"}
        subtitle={data ? (data.mois ? `À payer avant le ${deadline(data.mois)}. Les retards des mois précédents comptent aussi.` : "Le calendrier des mois se règle dans Frais de scolarité.") : undefined}
        actions={<>
          <select className="expense-select" aria-label="Mois" value={data?.mois?.id ?? ""} onChange={(event) => change(() => setMonth(event.target.value))}>{data?.calendrier.map((item) => <option key={item.id} value={item.id}>{item.libelle}</option>)}</select>
          <select className="expense-select" aria-label="Pôle" value={pole} onChange={(event) => change(() => setPole(event.target.value))}><option value="">Tous les pôles</option>{poles.map((name) => <option key={name} value={name}>{name}</option>)}</select>
          <select className="expense-select" aria-label="Niveau" value={level} onChange={(event) => change(() => setLevel(event.target.value))}><option value="">Tous les niveaux</option>{levels.map((code) => <option key={code} value={code}>{code}</option>)}</select>
          <select className="expense-select" aria-label="Situation" value={filter} onChange={(event) => change(() => setFilter(event.target.value as typeof filter))}><option value="">Payés et non payés</option><option value="late">Non payés (rouge)</option><option value="paid">Payés (vert)</option></select>
          <input className="expense-select" aria-label="Rechercher un étudiant" placeholder="Rechercher…" value={search} onChange={(event) => change(() => setSearch(event.target.value))} />
          <button className="outline-button small" disabled={!shown.length} onClick={print}><Printer size={14} aria-hidden="true" /> Imprimer</button>
        </>}
      >
        {follow.error && <p className="form-error">{follow.error}</p>}
        <div className="table-wrap">
          <table className="monthly-payments">
            <thead><tr><th>Étudiant</th><th>Classe</th><th>Téléphone</th><th>Payé</th><th>Reste</th><th>Situation</th><th /></tr></thead>
            <tbody>
              {paged.items.map((item) => {
                const [label, tone] = LABELS[item.statut];
                return (
                  <tr key={item.inscriptionId} className={item.statut === "PAYE" ? "is-paid" : isLate(item.statut) ? "is-unpaid" : undefined}>
                    <td className="strong-cell">{item.personne.nom} {item.personne.prenom}{item.personne.matricule && <small className="cell-detail">{item.personne.matricule}</small>}</td>
                    <td>{item.niveau} {item.filiere}</td>
                    <td>{item.personne.telephone ?? "—"}{item.personne.tuteurTelephone && <small className="cell-detail">Tuteur : {item.personne.tuteurTelephone}</small>}</td>
                    <td>{formatMoney(item.paye)}<small className="cell-detail">sur {formatMoney(item.attendu)}</small></td>
                    <td className="strong-cell">{formatMoney(item.reste)}{item.moisNonSoldes.length > 0 && <small className="cell-detail">{item.moisNonSoldes.join(", ")}</small>}</td>
                    <td><Badge tone={tone}>{label}</Badge></td>
                    <td className="action-group"><button className="row-action" onClick={() => navigateTo(pathForDossier({ type: "inscription", id: item.inscriptionId }))}>Dossier</button></td>
                  </tr>
                );
              })}
              {!shown.length && <Empty columns={7} loading={!data && !follow.error}>Aucun étudiant dans cette liste.</Empty>}
            </tbody>
          </table>
        </div>
        <PageBar page={paged.page} pageCount={paged.pageCount} total={paged.total} noun="étudiant(s)" onPage={paged.setPage} />
      </Panel>
    </>
  );
}
