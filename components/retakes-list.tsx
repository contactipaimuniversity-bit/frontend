"use client";

import { FormEvent, useState } from "react";
import { Printer } from "lucide-react";
import { toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, FormActions, Modal, PageActions, SearchBox, number, personName, send, today, useAction, useLoad } from "@/components/ui-kit";
import { tablePdf } from "@/lib/pdf-docs";
import { printTask } from "@/lib/print-progress";
import type { ResultLine } from "@/lib/results";
import { searchIn } from "@/lib/search-match";
import { formatDate } from "@/lib/types";

// Ceux qui sont passés avec du retard repassent les unités qui leur manquent.
// On touche un nom pour noter le rattrapage.

type Subject = { code: string; nom: string; coefficient: number; moyenne: number | null };
type Attempt = { date: string; session: string | null; notes: Array<{ code: string; nom: string; note: number }>; moyenne: number | null; validee: boolean };
type Debt = {
  id: string;
  personne: ResultLine["personne"];
  filiere: string;
  niveau: string;
  annee: string;
  semestre: number;
  code: string;
  nom: string;
  credits: number;
  moyenne: number | null;
  statut: string;
  matieres: Subject[];
  tentatives: Attempt[];
  dateAcquisition: string | null;
};
type Debts = { moyenneValidation: number; dettes: Debt[] };
const isDue = (debt: Debt) => debt.statut === "DETTE";

export function RetakesList({ canEdit, signal }: { canEdit: boolean; signal: number }) {
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Debt | null>(null);
  const debts = useLoad<Debts>(`/deliberations/dettes?statut=${all ? "TOUTES" : "DETTES"}`, signal);
  const list = debts.data?.dettes ?? [];
  const { rows: shown, near } = searchIn(list, query, (debt) => [personName(debt.personne), debt.personne.matricule, debt.nom], true);
  const due = list.filter(isDue);
  const people = new Set(due.map((debt) => debt.personne.id)).size;
  const row = (debt: Debt): ListItem<Debt> => ({
    key: debt.id, name: personName(debt.personne), detail: `${debt.nom}, ${debt.filiere} ${debt.niveau}, ${debt.annee}`, side: `${debt.credits} crédits`,
    marks: [isDue(debt) ? { text: "À rattraper", tone: "wait" } : { text: "Rattrapée", tone: "ok" }], row: debt,
  });
  const print = () => void printTask("Préparation de la liste…", () => tablePdf({
    title: "MATIÈRES À RATTRAPER",
    subtitle: `${people} ${people > 1 ? "étudiants" : "étudiant"}, ${due.length} ${due.length > 1 ? "unités" : "unité"}`,
    columns: [{ label: "Étudiant", width: 44 }, { label: "Matricule", width: 21 }, { label: "Études", width: 41 }, { label: "Unité", width: 40 }, { label: "Crédits", width: 16, align: "right" }, { label: "Moyenne", width: 18, align: "right" }],
    rows: shown.filter(isDue).map((debt) => [personName(debt.personne), debt.personne.matricule, `${debt.filiere} ${debt.niveau}, ${debt.annee}`, debt.nom, debt.credits, number(debt.moyenne)]),
    fileName: "matieres-a-rattraper.pdf",
  }));
  return (
    <>
      <PageActions>{due.length > 0 && <button type="button" className="secondary-button" onClick={print}><Printer size={18} aria-hidden="true" /> Imprimer</button>}</PageActions>
      <div className="list-tools">
        {list.length > 8 && <SearchBox value={query} onChange={setQuery} placeholder="Chercher un étudiant ou une matière" near={near} />}
        <label className="check-line inline"><input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} /><span>Montrer aussi celles déjà rattrapées</span></label>
      </div>
      {debts.error && <p className="notice warn">{debts.error}</p>}
      <ListRows faces={false} onOpen={setOpen} items={debts.data ? shown.map(row) : debts.error ? [] : null} empty={<p>{query ? "Aucun étudiant ni matière à ce nom." : all ? "Aucune matière à rattraper pour l'instant." : "Personne n'a de matière à rattraper."}</p>} />
      {open && <RetakeWindow debt={open} threshold={debts.data?.moyenneValidation ?? 10} canEdit={canEdit && isDue(open)} onClose={() => setOpen(null)} onSaved={debts.reload} />}
    </>
  );
}

/** Le résultat d'un rattrapage : une note par matière repassée. */
function RetakeWindow({ debt, threshold, canEdit, onClose, onSaved }: { debt: Debt; threshold: number; canEdit: boolean; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState<Record<string, string>>({});
  const action = useAction();
  const filled = Object.entries(notes).filter(([, note]) => note.trim() !== "");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const result = await send<{ statut: string; moyenne: string | null }>(`/deliberations/dettes/${debt.id}/rattrapage`, "POST", { date, session: "", notes: filled.map(([code, note]) => ({ code, note: note.replace(",", ".") })) }, true);
      toast(result.statut === "ACQUISE" ? `C'est rattrapé : ${debt.nom}.` : `${number(result.moyenne)} de moyenne : ${debt.nom} reste à rattraper.`, result.statut === "ACQUISE" ? "success" : "info");
      onSaved();
      onClose();
    });
  };
  const about = (
    <>
      <p className="quiet-note">{debt.filiere} {debt.niveau}, {debt.annee}, semestre {debt.semestre}</p>
      <Facts items={[["À rattraper", isDue(debt) ? `${debt.nom} (${debt.credits} crédits)` : null], ["Rattrapée", isDue(debt) ? null : `${debt.nom}${debt.dateAcquisition ? `, le ${formatDate(debt.dateAcquisition)}` : ""}`], ["Moyenne", debt.moyenne === null ? null : `${number(debt.moyenne)} sur 20`]]} />
      {debt.tentatives.length > 0 && <p className="quiet-note">Déjà passé : {debt.tentatives.map((attempt) => `le ${formatDate(attempt.date)}, ${attempt.notes.map((item) => `${item.nom} ${number(item.note)}`).join(", ")}`).join(" ; ")}.</p>}
    </>
  );
  if (!canEdit) return <Modal title={personName(debt.personne)} onClose={onClose}><div className="entity-form">{about}<div className="form-actions"><button type="button" className="primary-button compact" onClick={onClose}>Fermer</button></div></div></Modal>;
  return (
    <Modal title={personName(debt.personne)} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {about}
        <label>Date de l&apos;épreuve<input required type="date" max={today()} value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <div className="field">
          <span className="field-label">Notes obtenues, sur 20</span>
          <ul className="retake-lines">
            {debt.matieres.map((subject) => (
              <li key={subject.code}>
                <label><span><strong>{subject.nom}</strong><small>Avant : {subject.moyenne === null ? "pas de note" : number(subject.moyenne)}</small></span>
                  <input inputMode="decimal" pattern="([01]?[0-9]([.,][0-9]{1,2})?)|20([.,]0{1,2})?" title="Une note de 0 à 20" autoComplete="off" value={notes[subject.code] ?? ""} onChange={(event) => setNotes({ ...notes, [subject.code]: event.target.value })} />
                </label>
              </li>
            ))}
          </ul>
          <p className="quiet-note">La meilleure note est gardée. L&apos;unité est rattrapée à partir de {number(threshold)} de moyenne.</p>
        </div>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!filled.length} label="Enregistrer le rattrapage" onCancel={onClose} />
      </form>
    </Modal>
  );
}
