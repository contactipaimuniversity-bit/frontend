"use client";

import { Printer } from "lucide-react";
import { BlockView, MarkForm, MarkTable } from "@/components/evaluation-kit";
import { askConfirm, toast } from "@/components/feedback";
import { LoadingBlock, PageActions, send, useLoad } from "@/components/ui-kit";
import { evaluationsPdf, sheetsPdf } from "@/lib/evaluation-pdf";
import { BLOCKS, EvaluationRecord, KINDS, Sheet, average, outOfTen, roundName, roundTitle, until } from "@/lib/evaluations";
import { printTask } from "@/lib/print-progress";
import { navigateTo } from "@/lib/routes";
import { dayWords } from "@/lib/staff";
import { User } from "@/lib/types";

// Ma propre évaluation : je me donne mes notes, puis je lis celles de mon responsable.

type Mine = { relie: boolean; fiche: Sheet | null; evaluations: EvaluationRecord[] };

export function MyEvaluationPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const mine = useLoad<Mine>("/mon-evaluation", refreshSignal);
  const data = mine.data;
  if (!data) return <div className="content-scroll">{mine.error ? <p className="notice warn">{mine.error}</p> : <LoadingBlock lines={7} />}</div>;
  const [latest, ...older] = data.evaluations;
  const sheet = data.fiche;
  const saved = (next: Mine) => { mine.setData(next); onChanged(); };
  return (
    <div className="content-scroll sheet narrow">
      {latest && <PageActions><button type="button" className="secondary-button" onClick={() => void printTask("Préparation de votre évaluation…", () => evaluationsPdf([latest], "auto")).catch(() => undefined)}><Printer size={18} aria-hidden="true" /> Imprimer</button></PageActions>}
      {latest ? <Latest key={latest.id} record={latest} onSaved={saved} /> : (
        <div className="list-empty">
          <p>{data.relie ? "Vous n'avez pas d'évaluation pour l'instant. Quand ce sera le moment, l'accueil vous le dira." : user?.role === "admin" ? "Votre compte n'est relié à aucun employé : vous n'avez pas d'évaluation à remplir." : "Votre compte n'est pas encore relié à votre fiche d'employé. Demandez-le à l'administrateur de l'école."}</p>
          {!data.relie && user?.role === "admin" && <button type="button" className="secondary-button" onClick={() => navigateTo("/personnel?vue=dossiers")}>Ouvrir la liste des employés</button>}
        </div>
      )}
      {sheet && KINDS.some((kind) => sheet[kind].length) && (
        <details className="sheet-more sheet-part">
          <summary>Voir mes missions et mes objectifs</summary>
          {sheet.superieur && <p className="quiet-note">Votre responsable : {sheet.superieur}</p>}
          {KINDS.filter((kind) => kind !== "competences" && sheet[kind].length).map((kind) => <section key={kind} className="sheet-part"><h2>{BLOCKS[kind].mine}</h2><BlockView sections={sheet[kind]} empty="" /></section>)}
          <button type="button" className="secondary-button" onClick={() => void printTask("Préparation de votre fiche de poste…", () => sheetsPdf([sheet], ["poste", "objectifs"])).catch(() => undefined)}><Printer size={18} aria-hidden="true" /> Imprimer ma fiche de poste</button>
        </details>
      )}
      {older.length > 0 && (
        <details className="sheet-more sheet-part">
          <summary>Voir mes évaluations d&apos;avant</summary>
          <ul className="unit-lines money">
            {older.map((record) => <li key={record.id}><span><strong>{roundName(record.campagne)}</strong><small>{record.responsableLe ? outOfTen(average(record.notesResponsable, record.grille)) : "Pas noté"}</small></span><button type="button" className="link-button" onClick={() => void printTask("Préparation de votre évaluation…", () => evaluationsPdf([record], "auto")).catch(() => undefined)}><Printer size={17} aria-hidden="true" /> Imprimer</button></li>)}
          </ul>
        </details>
      )}
    </div>
  );
}

function Latest({ record, onSaved }: { record: EvaluationRecord; onSaved: (mine: Mine) => void }) {
  const { etat, dateDebut } = record.campagne;
  const own = { label: "Votre note", marks: record.notesEmploye };
  if (etat === "EN_COURS" && !record.employeLe)
    return (
      <section className="sheet-part">
        <h2>{roundTitle(record.campagne)}</h2>
        <p className="quiet-note">Donnez-vous une note de 1 à 10 à chaque question, {until(record.campagne)}. Votre responsable vous notera ensuite.</p>
        <MarkForm id={`${record.id}:moi`} sections={record.grille} notes={record.notesEmploye} comment={record.commentaireEmploye} label="Votre note" commentLabel="Votre remarque (facultatif)" finishLabel="Envoyer mes notes"
          beforeFinish={() => askConfirm({ title: "Envoyer vos notes ?", message: "Votre responsable les verra. Vous ne pourrez plus les changer.", confirmLabel: "Envoyer" })}
          onWrite={async (body) => {
            onSaved(await send<Mine>(`/mon-evaluation/${record.id}`, "PUT", body, true));
            if (body.terminer) toast("Vos notes sont envoyées.");
          }} />
      </section>
    );
  const marked = record.responsableLe !== null;
  return (
    <section className="sheet-part">
      <h2>{roundTitle(record.campagne)}</h2>
      {marked && <p className="big-money"><strong>{outOfTen(average(record.notesResponsable, record.grille))}</strong>{record.employeLe && ` · vous vous étiez donné ${outOfTen(average(record.notesEmploye, record.grille))}`}</p>}
      <p className={marked ? "quiet-note" : "notice"}>
        <span>{marked ? `Noté par ${record.responsableParNom}, le ${dayWords(record.responsableLe!)}.`
          : record.employeLe ? "Vos notes sont envoyées. Votre responsable n'a pas encore donné les siennes."
          : etat === "A_VENIR" ? `Vous pourrez vous noter à partir du ${dayWords(dateDebut)}.`
          : "La date est passée et vos notes ne sont pas parties. Votre responsable peut vous noter sans elles."}</span>
      </p>
      {marked && record.commentaireResponsable && <p className="notice"><span>Remarque de votre responsable : {record.commentaireResponsable}</span></p>}
      {(record.employeLe || marked) && <MarkTable sections={record.grille} sides={[...(record.employeLe ? [own] : []), ...(marked ? [{ label: "Son avis", marks: record.notesResponsable }] : [])]} />}
    </section>
  );
}
