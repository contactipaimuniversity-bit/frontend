"use client";

import { useState } from "react";
import { toast } from "@/components/feedback";
import { Badge, Empty, Panel, number, personName, send, useAction, useLoad } from "@/components/ui-kit";
import { monthLabel } from "@/lib/pdf-docs";
import { formatDate } from "@/lib/types";

type Teacher = { id: string; nom: string; prenom: string; matricule?: string };
type SheetLine = {
  date: string;
  creneauId: string;
  heureDebut: string;
  heureFin: string;
  classe: string;
  matiere: string;
  etat: "PRESENT" | "ABSENT" | "A_POINTER";
  seance: { id: string; dureeMinutes: number; heureArrivee: string | null; heureDepart: string | null } | null;
};
type TeacherSheetData = { annee: number; mois: number; enseignant: Teacher; lignes: SheetLine[]; exceptionnelles: Array<{ id: string; date: string; heureDebut: string; dureeMinutes: number; matiere: string; classe: string }>; heures: number; aPointer: number };

// Une séance de la feuille papier : heures réelles, présent ou absent.
function SheetRow({ line, canEdit, busy, onPresent, onAbsent, onCancel }: { line: SheetLine; canEdit: boolean; busy: boolean; onPresent: (arrival: string, departure: string) => void; onAbsent: () => void; onCancel: () => void }) {
  const [arrival, setArrival] = useState(line.seance?.heureArrivee ?? line.heureDebut);
  const [departure, setDeparture] = useState(line.seance?.heureDepart ?? line.heureFin);
  return (
    <tr>
      <td className="strong-cell">{new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" }).format(new Date(`${line.date}T12:00:00`))}<small className="cell-detail">{line.heureDebut} – {line.heureFin}</small></td>
      <td>{line.matiere}<small className="cell-detail">{line.classe}</small></td>
      <td><span className="action-group"><input type="time" className="expense-select" aria-label="Heure d'arrivée" disabled={!canEdit} value={arrival} onChange={(event) => setArrival(event.target.value)} /><input type="time" className="expense-select" aria-label="Heure de départ" disabled={!canEdit} value={departure} onChange={(event) => setDeparture(event.target.value)} /></span></td>
      <td>{line.etat === "PRESENT" ? <Badge tone="ok">{number((line.seance?.dureeMinutes ?? 0) / 60)} h</Badge> : line.etat === "ABSENT" ? <Badge tone="bad">Absent</Badge> : <Badge tone="off">À saisir</Badge>}</td>
      <td className="action-group">
        {canEdit && <button className="row-action" disabled={busy} onClick={() => onPresent(arrival, departure)}>{line.etat === "PRESENT" ? "Corriger" : "Présent"}</button>}
        {canEdit && line.etat === "A_POINTER" && <button className="row-action danger-row-action" disabled={busy} onClick={onAbsent}>Absent</button>}
        {canEdit && line.etat !== "A_POINTER" && <button className="row-action" disabled={busy} onClick={onCancel}>Annuler</button>}
      </td>
    </tr>
  );
}

// Report de la feuille de pointage papier d'un enseignant, mois par mois.
export function TeacherSheet({ canEdit, year, month }: { canEdit: boolean; year: number; month: number }) {
  const teachers = useLoad<{ data: Teacher[] }>("/rh/employes?categorie=ENSEIGNANT&statut=ACTIF&limit=200");
  const [teacherId, setTeacherId] = useState("");
  const sheet = useLoad<TeacherSheetData>(teacherId ? `/rh/pointage/enseignants/fiche?employeId=${teacherId}&annee=${year}&mois=${month}` : null);
  const action = useAction();
  const data = sheet.data;
  const run = (work: () => Promise<unknown>) => action.run(async () => { try { await work(); } finally { sheet.reload(); } });
  const present = (line: SheetLine, arrival: string, departure: string) => send("/rh/pointage/enseignants/presence", "POST", { creneauId: line.creneauId, date: line.date, heureArrivee: arrival, heureDepart: departure }, true);
  const waiting = data?.lignes.filter((line) => line.etat === "A_POINTER") ?? [];
  const allPresent = () =>
    run(async () => {
      for (const line of waiting) await present(line, line.heureDebut, line.heureFin);
      toast(`${waiting.length} séance(s) enregistrée(s).`);
    });
  return (
    <Panel
      eyebrow={monthLabel(year, month)}
      title={data ? `${personName(data.enseignant)} · ${number(data.heures)} h faites` : "Feuille d'un enseignant"}
      subtitle={data ? `${data.aPointer} séance(s) à saisir. Reportez la feuille papier : les heures s'additionnent toutes seules.` : "Choisissez un enseignant pour reporter sa feuille papier du mois."}
      actions={<>
        <select className="expense-select" aria-label="Enseignant" value={teacherId} onChange={(event) => setTeacherId(event.target.value)}><option value="">Choisir un enseignant</option>{teachers.data?.data.map((item) => <option key={item.id} value={item.id}>{personName(item)}</option>)}</select>
        {canEdit && waiting.length > 1 && <button className="outline-button small" disabled={action.busy} onClick={() => void allPresent()}>{action.busy ? "Enregistrement…" : `Présent aux ${waiting.length} séances`}</button>}
      </>}
    >
      {(sheet.error || action.error || teachers.error) && <p className="form-error">{action.error || sheet.error || teachers.error}</p>}
      {teacherId && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Jour</th><th>Cours</th><th>Arrivée – départ</th><th>État</th><th /></tr></thead>
            <tbody>
              {(data?.lignes ?? []).map((line) => (
                <SheetRow
                  key={`${line.creneauId}-${line.date}-${line.seance?.heureArrivee}-${line.seance?.heureDepart}`}
                  line={line}
                  canEdit={canEdit}
                  busy={action.busy}
                  onPresent={(arrival, departure) => void run(() => present(line, arrival, departure))}
                  onAbsent={() => void run(() => send("/rh/pointage/enseignants/absence", "POST", { creneauId: line.creneauId, date: line.date, justifiee: false, motif: "" }, true))}
                  onCancel={() => void run(() => send(`/rh/pointage/enseignants/${line.creneauId}?date=${line.date}`, "DELETE", undefined, true))}
                />
              ))}
              {!data?.lignes.length && <Empty columns={5} loading={!data && !sheet.error}>Aucun cours à l&apos;emploi du temps de cet enseignant ce mois-ci. Affectez-lui ses cours et ses créneaux, ou déclarez une séance exceptionnelle dans « Enseignement ».</Empty>}
            </tbody>
          </table>
        </div>
      )}
      {Boolean(data?.exceptionnelles.length) && (
        <>
          <p className="form-section-label">Séances exceptionnelles (hors emploi du temps)</p>
          <ul className="expense-pieces">{data?.exceptionnelles.map((item) => <li key={item.id}><span>{formatDate(item.date)} · {item.heureDebut} · {item.matiere} · {item.classe}</span><small>{number(item.dureeMinutes / 60)} h</small></li>)}</ul>
        </>
      )}
    </Panel>
  );
}
