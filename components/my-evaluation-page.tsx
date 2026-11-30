"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { CampaignBadge, MarksGrid, SectionsView, missingMarks } from "@/components/evaluation-kit";
import { askConfirm, toast } from "@/components/feedback";
import { LoadingBlock, PageIntro, Panel, Tabs, messageOf, send, useAction, useLoad } from "@/components/ui-kit";
import { SHEET_TITLES, average, campaignTitle, evaluationsPdf, sheetsPdf, type EvaluationRecord, type Sheet } from "@/lib/evaluation-pdf";
import { formatDate } from "@/lib/types";

type Mine = { fiche: Sheet | null; evaluations: EvaluationRecord[] };
type Tab = "evaluation" | "poste" | "objectifs";

const failed = (failure: unknown) => toast(messageOf(failure), "error");

function SelfEvaluation({ record, onSaved }: { record: EvaluationRecord; onSaved: (mine: Mine) => void }) {
  const [marks, setMarks] = useState(record.notesEmploye);
  const [comment, setComment] = useState(record.commentaireEmploye ?? "");
  const action = useAction();
  const editable = record.campagne.etat === "EN_COURS" && !record.employeLe;
  const missing = missingMarks(marks, record.grille);
  const save = async (finish: boolean) => {
    if (finish && !(await askConfirm({ title: "Envoyer votre auto-évaluation ?", message: "Vos notes partent à votre responsable et ne pourront plus être modifiées.", confirmLabel: "Envoyer" }))) return;
    void action.run(async () => {
      const mine = await send<Mine>(`/mon-evaluation/${record.id}`, "PUT", { notes: marks, commentaire: comment, terminer: finish }, true);
      toast(finish ? "Auto-évaluation envoyée." : "Brouillon enregistré.");
      onSaved(mine);
    });
  };
  const done = record.responsableLe !== null;
  const manager = average(record.notesResponsable, record.grille);
  return (
    <Panel
      eyebrow={campaignTitle(record.campagne)}
      title={<>Mon évaluation <CampaignBadge campaign={record.campagne} /></>}
      subtitle={
        editable
          ? `Notez-vous de 1 à 10 sur chaque question, jusqu'au ${formatDate(record.campagne.dateFin)} inclus. ${missing ? `${missing} question(s) sans note.` : "Toutes les questions sont notées."}`
          : record.employeLe
            ? `Envoyée le ${formatDate(record.employeLe)}. ${done ? `Note du responsable : ${manager} / 10.` : "Le responsable n'a pas encore rendu sa note."}`
            : record.campagne.etat === "A_VENIR" ? `Elle s'ouvrira le ${formatDate(record.campagne.dateDebut)}.` : "La période d'auto-évaluation est passée."
      }
      actions={<button className="outline-button small" onClick={() => void evaluationsPdf([record], !record.employeLe).catch(failed)}><Printer size={14} aria-hidden="true" /> Imprimer</button>}
    >
      <MarksGrid sections={record.grille} marks={marks} onChange={editable ? setMarks : undefined} other={done ? record.notesResponsable : undefined} otherLabel="Responsable" />
      <div className="entity-form">
        <label>Mon commentaire<textarea rows={3} maxLength={2000} disabled={!editable} value={comment} onChange={(event) => setComment(event.target.value)} /></label>
        {done && record.commentaireResponsable && <p className="marks-other">Commentaire du responsable ({record.responsableParNom}) : {record.commentaireResponsable}</p>}
        {action.error && <p className="form-error">{action.error}</p>}
        {editable && (
          <div className="form-actions">
            <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void save(false)}>Enregistrer le brouillon</button>
            <button type="button" className="primary-button compact" disabled={action.busy || missing > 0} onClick={() => void save(true)}>Envoyer au responsable</button>
          </div>
        )}
      </div>
    </Panel>
  );
}

// La fiche de poste, les objectifs et l'évaluation de la personne connectée.
export function MyEvaluationPage({ refreshSignal }: { refreshSignal: number }) {
  const mine = useLoad<Mine>("/mon-evaluation", refreshSignal);
  const [tab, setTab] = useState<Tab>("evaluation");
  const sheet = mine.data?.fiche;
  return (
    <div className="content-scroll">
      <PageIntro eyebrow="Mon espace" title="Mon évaluation" text="Votre fiche de poste, vos objectifs et votre évaluation. Vous êtes la seule personne à voir cette page, avec votre responsable." />
      {mine.error && <p className="form-error">{mine.error}</p>}
      {!mine.data && !mine.error && <LoadingBlock />}
      {mine.data && !sheet && <Panel title="Aucune fiche à votre nom"><p className="empty-state">Votre compte n&apos;est pas lié à votre dossier du personnel, ou votre fiche n&apos;est pas encore remplie. Voyez avec votre responsable.</p></Panel>}
      {sheet && mine.data && (
        <>
          <Tabs label="Rubrique" value={tab} onChange={setTab} tabs={[["evaluation", "Évaluation"], ["poste", "Fiche de poste"], ["objectifs", "Fiche d'objectifs"]]} />
          {tab === "evaluation" && (mine.data.evaluations.length
            ? mine.data.evaluations.map((record) => <SelfEvaluation key={`${record.id}-${record.employeLe}-${record.responsableLe}`} record={record} onSaved={mine.setData} />)
            : <Panel title="Aucune campagne"><p className="empty-state">Aucune campagne d&apos;évaluation n&apos;est ouverte pour l&apos;instant.</p></Panel>)}
          {tab !== "evaluation" && (
            <Panel eyebrow={sheet.fonction} title={SHEET_TITLES[tab]} subtitle={sheet.superieur ? `Sous l'autorité de : ${sheet.superieur}` : undefined} actions={<button className="outline-button small" onClick={() => void sheetsPdf([sheet], [tab]).catch(failed)}><Printer size={14} aria-hidden="true" /> Imprimer</button>}>
              <SectionsView sections={sheet[tab]} />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
