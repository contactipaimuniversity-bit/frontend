"use client";

import { FormEvent, useState } from "react";
import { Pencil, Printer } from "lucide-react";
import { CampaignBadge, MarksGrid, SectionsEditor, SectionsView, missingMarks } from "@/components/evaluation-kit";
import { askConfirm, toast } from "@/components/feedback";
import { Badge, Empty, FormActions, HubBack, LoadingBlock, Modal, PageIntro, Panel, Tabs, messageOf, number, send, today, useAction, useForm, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { PERIOD_LABELS, SHEET_TITLES, average, campaignTitle, evaluationsPdf, sheetsPdf, type Campaign, type EvaluationRecord, type Sheet, type SheetKind } from "@/lib/evaluation-pdf";
import { printTask } from "@/lib/print-progress";
import { User, formatDate } from "@/lib/types";

type Member = Sheet & { employeId: string; compteLie: boolean };
type Summary = { id: string; employeId: string | null; titulaire: string; fonction: string; employeLe: string | null; responsableLe: string | null; moyenneEmploye: number | null; moyenneResponsable: number | null };
type FullCampaign = Campaign & { evaluations: Summary[] };
type Board = { personnel: Member[]; campagnes: FullCampaign[]; modeles: Array<{ cle: string; fonction: string }> };

const BASE = "/evaluations-personnel";
const KINDS: SheetKind[] = ["poste", "objectifs", "competences"];
const LINE_LABELS: Record<SheetKind, string> = { poste: "Mission", objectifs: "Objectif", competences: "Question" };
const failed = (failure: unknown) => toast(messageOf(failure), "error");
const filled = (sheet: Sheet) => KINDS.filter((kind) => sheet[kind].some((section) => section.lignes.length)).length;

// ---------- Évaluation d'une personne ----------

function EvaluationEditor({ record, canEdit, onChange }: { record: EvaluationRecord; canEdit: boolean; onChange: (record: EvaluationRecord) => void }) {
  // Sans compte, l'auto-évaluation se fait sur papier et se recopie ici.
  const paper = !record.compteLie && !record.employeLe && record.campagne.etat === "EN_COURS";
  const canMark = record.campagne.etat !== "CLOTUREE" && (record.employeLe !== null || record.campagne.etat === "TERMINEE");
  const editing = canEdit && (paper || canMark);
  const [marks, setMarks] = useState(paper ? record.notesEmploye : record.notesResponsable);
  const [comment, setComment] = useState((paper ? record.commentaireEmploye : record.commentaireResponsable) ?? "");
  const action = useAction();
  const missing = missingMarks(marks, record.grille);
  const own = average(record.notesEmploye, record.grille);
  const save = (finish: boolean) =>
    action.run(async () => {
      onChange(await send<EvaluationRecord>(`${BASE}/evaluations/${record.id}/${paper ? "fiche-papier" : "responsable"}`, "PUT", { notes: marks, commentaire: comment, terminer: finish }, true));
      toast(finish ? (paper ? "Auto-évaluation enregistrée." : "Évaluation terminée : la personne voit votre note.") : "Brouillon enregistré.");
    });
  return (
    <>
      <p className="panel-subtitle">
        {campaignTitle(record.campagne)} <CampaignBadge campaign={record.campagne} />{" "}
        {paper
          ? "Cette personne n'a pas de compte : recopiez ici les notes de sa fiche papier."
          : record.employeLe
            ? `Auto-évaluation envoyée le ${formatDate(record.employeLe)}${own === null ? "" : `, moyenne ${number(own)} / 10`}. À vous de noter.`
            : canMark ? "La personne ne s'est pas évaluée à temps : vous pouvez noter." : "En attente de son auto-évaluation : vous pourrez noter ensuite."}
      </p>
      <MarksGrid sections={record.grille} marks={marks} onChange={editing ? setMarks : undefined} other={paper ? undefined : record.notesEmploye} otherLabel="Sa note" />
      <div className="entity-form">
        {!paper && record.commentaireEmploye && <p className="marks-other">Son commentaire : {record.commentaireEmploye}</p>}
        {(editing || comment) && <label>{paper ? "Commentaire de la personne" : "Commentaire du responsable"}<textarea rows={3} maxLength={2000} disabled={!editing} value={comment} onChange={(event) => setComment(event.target.value)} /></label>}
        {record.responsableLe && <p className="panel-subtitle">Terminée le {formatDate(record.responsableLe)} par {record.responsableParNom}.</p>}
        {action.error && <p className="form-error">{action.error}</p>}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={() => void evaluationsPdf([record], !record.employeLe && !record.responsableLe).catch(failed)}><Printer size={15} aria-hidden="true" /> Imprimer</button>
          {editing && <>
            <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void save(false)}>Enregistrer le brouillon</button>
            <button type="button" className="primary-button compact" disabled={action.busy || missing > 0} onClick={() => void save(true)}>{missing ? `${missing} question(s) à noter` : paper ? "Valider l'auto-évaluation" : "Terminer l'évaluation"}</button>
          </>}
        </div>
      </div>
    </>
  );
}

function EvaluationTab({ id, canEdit }: { id: string; canEdit: boolean }) {
  const record = useLoad<EvaluationRecord>(`${BASE}/evaluations/${id}`);
  const [version, setVersion] = useState(0);
  if (!record.data) return record.error ? <p className="form-error">{record.error}</p> : <LoadingBlock />;
  return <EvaluationEditor key={version} record={record.data} canEdit={canEdit} onChange={(next) => { record.setData(next); setVersion((current) => current + 1); }} />;
}

// ---------- Fiche d'une personne ----------

function SheetTab({ member, kind, board, canEdit, running, onSaved, onDirty }: { member: Member; kind: SheetKind; board: Board; canEdit: boolean; running: boolean; onSaved: (board: Board) => void; onDirty: (dirty: boolean) => void }) {
  const [draft, setDraftValue] = useState<Sheet["poste"] | null>(null);
  const [superior, setSuperior] = useState(member.superieur ?? "");
  const [model, setModel] = useState("");
  const action = useAction();
  const setDraft = (next: Sheet["poste"] | null) => { setDraftValue(next); onDirty(next !== null); };
  const save = (body: object, done: string) =>
    action.run(async () => {
      onSaved(await send<Board>(`${BASE}/fiches/${member.employeId}`, "PATCH", body, true));
      setDraft(null);
      toast(done);
    });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save({ [kind]: draft, ...(kind === "poste" ? { superieur: superior } : {}) }, running ? "Enregistré. La campagne en cours suit la fiche." : "Enregistré.");
  };
  if (draft)
    return (
      <form className="entity-form" onSubmit={submit}>
        {kind === "poste" && <label>Sous l&apos;autorité de<input maxLength={120} value={superior} onChange={(event) => setSuperior(event.target.value)} /></label>}
        <SectionsEditor sections={draft} onChange={setDraft} lineLabel={LINE_LABELS[kind]} detailLabel={kind === "objectifs" ? "Indicateur de réussite" : undefined} />
        {action.error && <p className="form-error">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={() => setDraft(null)} />
      </form>
    );
  return (
    <>
      {filled(member) === 0 && canEdit && (
        <div className="sheet-start">
          <span>Fiche vide. Partez d&apos;un modèle, puis modifiez-le :</span>
          <select className="expense-select" aria-label="Modèle de fiche" value={model} onChange={(event) => setModel(event.target.value)}><option value="">Choisir un modèle</option>{board.modeles.map((item) => <option key={item.cle} value={item.cle}>{item.fonction}</option>)}</select>
          <button type="button" className="outline-button small" disabled={!model || action.busy} onClick={() => void save({ modele: model }, "Modèle repris : relisez-le et modifiez-le.")}>Utiliser</button>
        </div>
      )}
      {action.error && <p className="form-error">{action.error}</p>}
      <SectionsView sections={member[kind]} />
      <div className="form-actions">
        <button type="button" className="secondary-button" disabled={!member[kind].length} onClick={() => void sheetsPdf([member], [kind]).catch(failed)}><Printer size={15} aria-hidden="true" /> Imprimer</button>
        {canEdit && <button type="button" className="primary-button compact" onClick={() => setDraft(member[kind])}><Pencil size={15} aria-hidden="true" /> Modifier</button>}
      </div>
    </>
  );
}

type PersonTab = SheetKind | "evaluation";

function PersonPage({ member, evaluation, board, canEdit, running, onBack, onSaved }: { member: Member; evaluation: Summary | undefined; board: Board; canEdit: boolean; running: boolean; onBack: () => void; onSaved: (board: Board) => void }) {
  const [tab, setTab] = useState<PersonTab>(evaluation ? "evaluation" : "poste");
  const [dirty, setDirty] = useState(false);
  const leave = async (next: () => void) => {
    if (dirty && !(await askConfirm({ title: "Abandonner les modifications ?", message: "Elles ne sont pas enregistrées.", confirmLabel: "Abandonner", danger: true }))) return;
    setDirty(false);
    next();
  };
  const tabs: Array<[PersonTab, string]> = [...(evaluation ? ([["evaluation", "Évaluation"]] as Array<[PersonTab, string]>) : []), ...KINDS.map((kind) => [kind, SHEET_TITLES[kind]] as [PersonTab, string])];
  return (
    <>
      <HubBack label="Évaluation du personnel" onBack={() => void leave(onBack)} />
      <Panel eyebrow={member.fonction} title={member.titulaire} subtitle={member.compteLie ? undefined : "Sans compte : pour qu'elle s'évalue elle-même, liez son compte dans Personnel › sa fiche."}>
        <Tabs label="Rubrique" value={tab} onChange={(next) => void leave(() => setTab(next))} tabs={tabs} />
        {tab === "evaluation" && evaluation
          ? <EvaluationTab id={evaluation.id} canEdit={canEdit} />
          : tab !== "evaluation" && <SheetTab key={tab} member={member} kind={tab} board={board} canEdit={canEdit} running={running} onSaved={onSaved} onDirty={setDirty} />}
      </Panel>
    </>
  );
}

// ---------- Campagne ----------

function CampaignForm({ campaign, onClose, onSaved }: { campaign: FullCampaign | null; onClose: () => void; onSaved: (board: Board) => void }) {
  const month = new Date().getMonth();
  const form = useForm({ periode: campaign?.periode ?? (month >= 2 && month <= 7 ? "MI_ANNEE" : "FIN_ANNEE"), annee: String(campaign?.annee ?? new Date().getFullYear()), dateDebut: campaign?.dateDebut.slice(0, 10) ?? today(), dateFin: campaign?.dateFin.slice(0, 10) ?? "" });
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const { dateDebut, dateFin } = form.values;
      onSaved(await send<Board>(campaign ? `${BASE}/campagnes/${campaign.id}` : `${BASE}/campagnes`, campaign ? "PATCH" : "POST", campaign ? { dateDebut, dateFin } : form.values, true));
      toast(campaign ? "Dates enregistrées." : "Campagne ouverte.");
    });
  };
  return (
    <Modal title={campaign ? `Dates · ${campaignTitle(campaign)}` : "Ouvrir une campagne d'évaluation"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {!campaign && (
          <div className="form-grid">
            <label>Période<select {...form.bind("periode")}>{Object.entries(PERIOD_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>Année<input required type="number" min={2020} max={2100} {...form.bind("annee")} /></label>
          </div>
        )}
        <div className="form-grid">
          <label>Date de début<input required type="date" {...form.bind("dateDebut")} /></label>
          <label>Date de fin<input required type="date" min={form.values.dateDebut} {...form.bind("dateFin")} /></label>
        </div>
        <p className="panel-subtitle">Entre ces dates, chacun remplit son auto-évaluation. Elle se ferme ensuite toute seule.</p>
        {action.error && <p className="form-error">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} label={campaign ? "Enregistrer" : "Ouvrir la campagne"} />
      </form>
    </Modal>
  );
}

// Le personnel, sa fiche et son évaluation : tout sur une seule liste.
export function StaffEvaluationPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const list = useLoad<Board>(BASE, refreshSignal);
  const [openId, setOpenId] = useState<string | null>(null);
  const [campaignId, setCampaignId] = useState("");
  const [editing, setEditing] = useState<FullCampaign | "new" | null>(null);
  const action = useAction();
  const canEdit = hasAccess(user, "evaluations", "edit");
  const board = list.data;
  const campaign = board?.campagnes.find((item) => item.id === campaignId) ?? board?.campagnes[0];
  const evaluationOf = (employeId: string) => campaign?.evaluations.find((item) => item.employeId === employeId);
  const opened = board?.personnel.find((item) => item.employeId === openId);
  const ready = board?.personnel.filter((item) => filled(item) > 0) ?? [];
  const active = campaign && campaign.etat !== "CLOTUREE";
  const printSheets = () => void sheetsPdf(ready, ["poste", "objectifs"]).catch(failed);
  const printEvaluations = (from: FullCampaign) =>
    void printTask("Préparation des évaluations…", async () => {
      await evaluationsPdf(await apiFetch<EvaluationRecord[]>(`${BASE}/campagnes/${from.id}/evaluations`, { skipCache: true }), "auto");
    }).catch(failed);
  const toggle = async (target: FullCampaign) => {
    const closing = target.etat !== "CLOTUREE";
    const waiting = target.evaluations.filter((item) => !item.responsableLe).length;
    if (closing && !(await askConfirm({ title: `Clôturer « ${campaignTitle(target)} » ?`, message: waiting ? `${waiting} évaluation(s) ne sont pas terminées. Plus aucune note ne pourra changer.` : "Plus aucune note ne pourra changer.", confirmLabel: "Clôturer", danger: true }))) return;
    void action.run(async () => list.setData(await send<Board>(`${BASE}/campagnes/${target.id}/${closing ? "cloturer" : "rouvrir"}`, "POST", {}, true)));
  };
  if (board && opened)
    return (
      <div className="content-scroll">
        <PersonPage key={opened.employeId} member={opened} evaluation={evaluationOf(opened.employeId)} board={board} canEdit={canEdit} running={Boolean(campaign && ["A_VENIR", "EN_COURS"].includes(campaign.etat))} onBack={() => { setOpenId(null); list.reload(); }} onSaved={list.setData} />
      </div>
    );
  return (
    <div className="content-scroll">
      <PageIntro eyebrow="Ressources humaines" title="Évaluation du personnel" text="Ouvrez une personne pour remplir sa fiche de poste, ses objectifs et ses questions, ou pour la noter pendant une campagne.">
        {canEdit && !active && board && <button className="primary-button compact" disabled={!ready.length} title={ready.length ? undefined : "Remplissez d'abord une fiche"} onClick={() => setEditing("new")}>Ouvrir une campagne</button>}
      </PageIntro>
      {(list.error || action.error) && <p className="form-error">{action.error || list.error}</p>}
      {!board && !list.error && <LoadingBlock />}
      {board && campaign && (
        <Panel
          eyebrow="Campagne"
          title={<>{campaignTitle(campaign)} <CampaignBadge campaign={campaign} /></>}
          subtitle={`Du ${formatDate(campaign.dateDebut)} au ${formatDate(campaign.dateFin)} · ${campaign.evaluations.filter((item) => item.employeLe).length} auto-évaluation(s) reçue(s), ${campaign.evaluations.filter((item) => item.responsableLe).length} terminée(s) sur ${campaign.evaluations.length}`}
          actions={<>
            {board.campagnes.length > 1 && <select className="expense-select" aria-label="Campagne affichée" value={campaign.id} onChange={(event) => setCampaignId(event.target.value)}>{board.campagnes.map((item) => <option key={item.id} value={item.id}>{campaignTitle(item)}</option>)}</select>}
            <button className="outline-button small" onClick={() => printEvaluations(campaign)}><Printer size={14} aria-hidden="true" /> Imprimer les évaluations</button>
            {canEdit && active && <button className="outline-button small" onClick={() => setEditing(campaign)}>Dates</button>}
            {canEdit && <button className="outline-button small" disabled={action.busy} onClick={() => void toggle(campaign)}>{active ? "Clôturer" : "Rouvrir"}</button>}
          </>}
        >{null}</Panel>
      )}
      {board && (
        <Panel eyebrow="Personnel" title={`${board.personnel.length} personne(s)`} subtitle="Le personnel actif enregistré dans Personnel, hors vacataires." actions={ready.length ? <button className="outline-button small" onClick={printSheets}><Printer size={14} aria-hidden="true" /> Imprimer les fiches</button> : undefined}>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Personne</th><th>Fiches</th>{campaign && <><th>Auto-évaluation</th><th>Responsable</th></>}<th /></tr></thead>
              <tbody>
                {board.personnel.map((member) => {
                  const done = filled(member);
                  const evaluation = evaluationOf(member.employeId);
                  return (
                    <tr key={member.employeId}>
                      <td className="strong-cell">{member.titulaire}<small className="cell-detail">{member.fonction}</small></td>
                      <td>{done === 3 ? <Badge tone="ok">Remplies</Badge> : <Badge tone="wait">{done ? `${done} sur 3` : "À remplir"}</Badge>}</td>
                      {campaign && <>
                        <td>{!evaluation ? "—" : evaluation.employeLe ? <Badge tone="ok">{number(evaluation.moyenneEmploye)} / 10</Badge> : <Badge tone="wait">En attente</Badge>}</td>
                        <td>{!evaluation ? "—" : evaluation.responsableLe ? <Badge tone="ok">{number(evaluation.moyenneResponsable)} / 10</Badge> : evaluation.employeLe ? <Badge tone="bad">À noter</Badge> : "—"}</td>
                      </>}
                      <td className="action-group"><button className="row-action" onClick={() => setOpenId(member.employeId)}>Ouvrir</button></td>
                    </tr>
                  );
                })}
                {!board.personnel.length && <Empty columns={campaign ? 5 : 3}>Aucun personnel actif. Ajoutez-le dans Personnel.</Empty>}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {editing && <CampaignForm campaign={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={(next) => { list.setData(next); setCampaignId(""); setEditing(null); }} />}
    </div>
  );
}
