"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Badge, Empty, PageBar, Panel, downloadPdf, useLoad, usePaged } from "@/components/ui-kit";
import { navigateTo, pathForDossier } from "@/lib/routes";
import { matchLevel } from "@/lib/search-match";
import { formatDate, formatMoney } from "@/lib/types";

type Status = "PAYE" | "PARTIEL" | "NON_PAYE" | "RIEN_A_PAYER" | "SANS_ECHEANCE";
type Line = { inscriptionId: string; niveau: string; filiere: string; personne: { id: string; nom: string; prenom: string; matricule: string | null; telephone: string | null; tuteurTelephone: string | null }; attendu: number; paye: number; reste: number; moisNonSoldes: string[]; statut: Status };
export type MonthlyFollowUp = { mois: string; anneeScolaire: string; dateLimite: string | null; depasse: boolean; payes: number; nonPayes: number; partiels: number; sansEcheance: number; resteTotal: number; etudiants: Line[] };

const LABELS: Record<Status, [string, "ok" | "bad" | "off"]> = { PAYE: ["Payé", "ok"], PARTIEL: ["Payé en partie", "bad"], NON_PAYE: ["Non payé", "bad"], RIEN_A_PAYER: ["Rien à payer", "off"], SANS_ECHEANCE: ["Échéancier à définir", "off"] };
const isLate = (status: Status) => status === "NON_PAYE" || status === "PARTIEL";
const monthName = (month: string) => new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(new Date(`${month}-01T12:00:00`));

/** Phrase d'alerte du suivi : avant la date limite, puis une fois dépassée. */
export function monthlyAlert(data: MonthlyFollowUp) {
  if (!data.nonPayes) return null;
  const limit = data.dateLimite ? formatDate(data.dateLimite) : null;
  return data.depasse
    ? `${data.nonPayes} étudiant(s) n'ont pas payé à la date limite${limit ? ` du ${limit}` : ""} : ${formatMoney(data.resteTotal)} à recouvrer.`
    : `${data.nonPayes} étudiant(s) doivent encore payer${limit ? ` au plus tard le ${limit}` : ""} : ${formatMoney(data.resteTotal)} attendus.`;
}

// Qui a payé (vert) et qui n'a pas payé (rouge) la scolarité du mois.
export function MonthlyPaymentsPanel({ refreshSignal }: { refreshSignal: number }) {
  const [month, setMonth] = useState("");
  const [filter, setFilter] = useState<"" | "late" | "paid">("");
  const [search, setSearch] = useState("");
  const follow = useLoad<MonthlyFollowUp>(`/rapports/mensualites${month ? `?mois=${month}` : ""}`, refreshSignal);
  const data = follow.data;
  const shown = (data?.etudiants ?? []).filter((item) => (filter === "late" ? isLate(item.statut) : filter === "paid" ? item.statut === "PAYE" : true) && matchLevel(search, item.personne.nom, item.personne.prenom, item.personne.matricule, item.personne.telephone, item.filiere, item.niveau) > 0);
  const paged = usePaged(shown, 30);
  const change = (next: () => void) => { paged.setPage(1); next(); };
  const alert = data && monthlyAlert(data);
  const print = () =>
    data &&
    downloadPdf(`paiements-${data.mois}.pdf`, `Paiements · ${monthName(data.mois)}`, `${data.payes} payé(s) · ${data.nonPayes} non payé(s)${data.dateLimite ? ` · date limite ${formatDate(data.dateLimite)}` : ""}`, [
      ["N°", "Nom et prénom", "Matricule", "Classe", "Téléphone", "Tél. tuteur", "Payé", "Reste", "Situation"],
      ...shown.map((item, index) => [index + 1, `${item.personne.nom} ${item.personne.prenom}`, item.personne.matricule, `${item.niveau} ${item.filiere}`, item.personne.telephone, item.personne.tuteurTelephone, formatMoney(item.paye), formatMoney(item.reste), LABELS[item.statut][0]]),
    ]);
  return (
    <>
      {alert && <p className={`payment-alert ${data?.depasse ? "is-late" : ""}`} role="status">{alert}</p>}
      <Panel
        eyebrow="Scolarité du mois"
        title={data ? <>{monthName(data.mois)} <Badge tone="ok">{data.payes} payé(s)</Badge> <Badge tone="bad">{data.nonPayes} non payé(s)</Badge></> : "Chargement…"}
        subtitle={data ? `${data.dateLimite ? `À payer au plus tard le ${formatDate(data.dateLimite)}. ` : ""}Les mois précédents non soldés comptent aussi.${data.sansEcheance ? ` ${data.sansEcheance} étudiant(s) n'ont rien à payer ou n'ont pas encore d'échéancier.` : ""}` : undefined}
        actions={<>
          <input type="month" className="expense-select" aria-label="Mois" value={data?.mois ?? month} onChange={(event) => event.target.value && change(() => setMonth(event.target.value))} />
          <select className="expense-select" aria-label="Situation" value={filter} onChange={(event) => change(() => setFilter(event.target.value as typeof filter))}><option value="">Tous</option><option value="late">Non payés (rouge)</option><option value="paid">Payés (vert)</option></select>
          <input className="expense-select" aria-label="Rechercher un étudiant" placeholder="Rechercher…" value={search} onChange={(event) => change(() => setSearch(event.target.value))} />
          <button className="outline-button small" disabled={!shown.length} onClick={print}><Printer size={14} aria-hidden="true" /> Imprimer</button>
        </>}
      >
        {follow.error && <p className="form-error">{follow.error}</p>}
        <div className="table-wrap">
          <table className="monthly-payments">
            <thead><tr><th>Étudiant</th><th>Classe</th><th>Téléphone</th><th>Attendu</th><th>Payé</th><th>Reste</th><th>Situation</th><th /></tr></thead>
            <tbody>
              {paged.items.map((item) => {
                const [label, tone] = LABELS[item.statut];
                return (
                  <tr key={item.inscriptionId} className={item.statut === "PAYE" ? "is-paid" : isLate(item.statut) ? "is-unpaid" : undefined}>
                    <td className="strong-cell">{item.personne.nom} {item.personne.prenom}{item.personne.matricule && <small className="cell-detail">{item.personne.matricule}</small>}</td>
                    <td>{item.niveau} {item.filiere}</td>
                    <td>{item.personne.telephone ?? "—"}{item.personne.tuteurTelephone && <small className="cell-detail">Tuteur : {item.personne.tuteurTelephone}</small>}</td>
                    <td>{formatMoney(item.attendu)}</td>
                    <td>{formatMoney(item.paye)}</td>
                    <td className="strong-cell">{formatMoney(item.reste)}{item.moisNonSoldes.length > 0 && <small className="cell-detail">{item.moisNonSoldes.join(", ")}</small>}</td>
                    <td><Badge tone={tone}>{label}</Badge></td>
                    <td className="action-group"><button className="row-action" onClick={() => navigateTo(pathForDossier({ type: "inscription", id: item.inscriptionId }))}>Dossier</button></td>
                  </tr>
                );
              })}
              {!shown.length && <Empty columns={8} loading={!data && !follow.error}>Aucun étudiant dans cette liste.</Empty>}
            </tbody>
          </table>
        </div>
        <PageBar page={paged.page} pageCount={paged.pageCount} total={paged.total} noun="étudiant(s)" onPage={paged.setPage} />
      </Panel>
    </>
  );
}
