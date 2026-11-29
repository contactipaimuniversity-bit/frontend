"use client";

import { FormEvent, useState } from "react";
import { Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { CampaignBadge, MarksGrid, SectionsEditor, SectionsView, missingMarks } from "@/components/evaluation-kit";
import { askConfirm, toast } from "@/components/feedback";
import { Badge, Empty, FormActions, HubBack, LoadingBlock, Modal, PageIntro, Panel, Tabs, messageOf, number, send, today, useAction, useForm, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { NO_HOLDER, PERIOD_LABELS, SHEET_TITLES, average, campaignTitle, evaluationsPdf, sheetsPdf, type Campaign, type EvaluationRecord, type Sheet, type SheetKind } from "@/lib/evaluation-pdf";
import { printTask } from "@/lib/print-progress";
import { User, formatDate } from "@/lib/types";

type StaffSheet = Sheet & { id: string; employeId: string | null; utilisateurId: string | null; modifieLe: string; modifieParNom: string };
type Sheets = {
  fiches: StaffSheet[];
  employes: Array<{ id: string; nom: string; prenom: string; fonction: string }>;
  utilisateurs: Array<{ id: string; nom: string; prenom: string | null; email: string }>;
  modeles: Array<{ cle: string; fonction: string }>;
};
type Summary = { id: string; titulaire: string; fonction: string; questions: number; compteLie: boolean; employeLe: string | null; responsableLe: string | null; moyenneEmploye: number | null; moyenneResponsable: number | null };
type FullCampaign = Campaign & { ouverteParNom: string; evaluations: Summary[] };

const BASE = "/evaluations-personnel";
const KINDS: SheetKind[] = ["poste", "objectifs", "competences"];
const LINE_LABELS: Record<SheetKind, string> = { poste: "Mission", objectifs: "Objectif", competences: "Question" };
const failed = (failure: unknown) => toast(messageOf(failure), "error");

// ---------- Fiches ----------

function IdentityForm({ sheet, data, onClose, onSaved }: { sheet: StaffSheet | null; data: Sheets; onClose: () => void; onSaved: (sheets: Sheets) => void }) {
  const form = useForm({ titulaire: sheet && sheet.titulaire !== NO_HOLDER ? sheet.titulaire : "", fonction: sheet?.fonction ?? "", superieur: sheet?.superieur ?? "", employeId: sheet?.employeId ?? "", utilisateurId: sheet?.utilisateurId ?? "", modele: "" });
  const action = useAction();
  const pickEmployee = (id: string) => {
    const employee = data.employes.find((item) => item.id === id);
    form.setValues((current) => ({ ...current, employeId: id, titulaire: current.titulaire || (employee ? `${employee.prenom} ${employee.nom}` : ""), fonction: current.fonction || employee?.fonction || "" }));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const { modele, ...values } = form.values;
      onSaved(await send<Sheets>(sheet ? `${BASE}/fiches/${sheet.id}` : `${BASE}/fiches`, sheet ? "PATCH" : "POST", sheet ? values : { ...values, modele }, true));
      toast(sheet ? "Fiche enregistrée." : "Fiche créée.");
    });
  };
  return (
    <Modal title={sheet ? `Modifier · ${sheet.titulaire === NO_HOLDER ? sheet.fonction : sheet.titulaire}` : "Nouvelle fiche"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {!sheet && (
          <label>Partir d&apos;un modèle
            <select {...form.bind("modele")}><option value="">Fiche vide</option>{data.modeles.map((item) => <option key={item.cle} value={item.cle}>{item.fonction}</option>)}</select>
          </label>
        )}
        <label>Dossier du personnel (facultatif)
          <select value={form.values.employeId} onChange={(event) => pickEmployee(event.target.value)}><option value="">Aucun</option>{data.employes.map((item) => <option key={item.id} value={item.id}>{item.nom} {item.prenom} · {item.fonction}</option>)}</select>
        </label>
        <label>Compte de connexion
          <select {...form.bind("utilisateurId")}><option value="">Aucun : auto-évaluation sur papier</option>{data.utilisateurs.map((item) => <option key={item.id} value={item.id}>{[item.prenom, item.nom].filter(Boolean).join(" ")} · {item.email}</option>)}</select>
          <small className="cell-detail">La personne s&apos;évalue elle-même en se connectant avec ce compte.</small>
        </label>
        <label>Nom<input required minLength={2} maxLength={120} {...form.bind("titulaire")} /></label>
        <label>Fonction<input required={Boolean(sheet) || !form.values.modele} maxLength={120} {...form.bind("fonction")} /></label>
        <label>Sous l&apos;autorité de<input maxLength={120} {...form.bind("superieur")} /></label>
        {action.error && <p className="form-error">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} label={sheet ? "Enregistrer" : "Créer la fiche"} />
      </form>
    </Modal>
  );
}

function SheetDetail({ sheet, canEdit, onBack, onEdit, onSaved }: { sheet: StaffSheet; canEdit: boolean; onBack: () => void; onEdit: () => void; onSaved: (sheets: Sheets) => void }) {
  const [kind, setKind] = useState<SheetKind>("poste");
  const [draft, setDraft] = useState<Sheet["poste"] | null>(null);
  const action = useAction();
  const open = async (next: SheetKind) => {
    if (draft && !(await askConfirm({ title: "Abandonner les modifications ?", message: "Elles ne sont pas enregistrées.", confirmLabel: "Abandonner", danger: true }))) return;
    setDraft(null);
    setKind(next);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      onSaved(await send<Sheets>(`${BASE}/fiches/${sheet.id}`, "PATCH", { [kind]: draft }, true));
      setDraft(null);
      toast("Fiche enregistrée.");
    });
  };
  return (
    <>
      <HubBack label="Fiches" onBack={onBack} />
      <Panel
        eyebrow={sheet.fonction}
        title={sheet.titulaire === NO_HOLDER ? <Badge tone="wait">Personne à renseigner</Badge> : sheet.titulaire}
        subtitle={`${sheet.superieur ? `Sous l'autorité de : ${sheet.superieur} · ` : ""}Modifiée le ${formatDate(sheet.modifieLe)} par ${sheet.modifieParNom}`}
        actions={<>{canEdit && <button className="outline-button small" onClick={onEdit}><Pencil size={14} aria-hidden="true" /> Identité et compte</button>}<button className="outline-button small" onClick={() => void sheetsPdf([sheet], ["poste", "objectifs"]).catch(failed)}><Printer size={14} aria-hidden="true" /> Poste et objectifs</button></>}
      >
        <Tabs label="Fiche" value={kind} onChange={(next) => void open(next)} tabs={KINDS.map((item) => [item, SHEET_TITLES[item]] as [SheetKind, string])} />
        {draft ? (
          <form className="entity-form" onSubmit={submit}>
            <SectionsEditor sections={draft} onChange={setDraft} lineLabel={LINE_LABELS[kind]} detailLabel={kind === "objectifs" ? "Indicateur de réussite" : undefined} />
            {action.error && <p className="form-error">{action.error}</p>}
            <FormActions busy={action.busy} onCancel={() => setDraft(null)} />
          </form>
        ) : (
          <>
            <SectionsView sections={sheet[kind]} />
            <div className="form-actions">
              <button type="button" className="secondary-button" onClick={() => void sheetsPdf([sheet], [kind]).catch(failed)}><Printer size={15} aria-hidden="true" /> Imprimer cette fiche</button>
              {canEdit && <button type="button" className="primary-button compact" onClick={() => setDraft(sheet[kind])}><Pencil size={15} aria-hidden="true" /> Modifier les rubriques</button>}
            </div>
          </>
        )}
      </Panel>
    </>
  );
}

function SheetsPanel({ canEdit, refreshSignal }: { canEdit: boolean; refreshSignal: number }) {
  const list = useLoad<Sheets>(`${BASE}/fiches`, refreshSignal);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<StaffSheet | "new" | null>(null);
  const action = useAction();
  const data = list.data;
  if (!data) return list.error ? <p className="form-error">{list.error}</p> : <LoadingBlock />;
  const account = (sheet: StaffSheet) => data.utilisateurs.find((item) => item.id === sheet.utilisateurId);
  const opened = data.fiches.find((item) => item.id === openId);
  const saved = (next: Sheets) => { list.setData(next); setEditing(null); };
  const prepare = () => action.run(async () => { list.setData(await send<Sheets>(`${BASE}/fiches/initialiser`, "POST", {}, true)); toast("Les fiches par poste sont prêtes : indiquez la personne de chacune."); });
  const remove = async (sheet: StaffSheet) => {
    if (!(await askConfirm({ title: `Retirer la fiche ${sheet.titulaire === NO_HOLDER ? `« ${sheet.fonction} »` : `de ${sheet.titulaire}`} ?`, message: "Si cette personne a déjà été évaluée, ses évaluations passées restent consultables.", confirmLabel: "Retirer", danger: true }))) return;
    void action.run(async () => list.setData(await send<Sheets>(`${BASE}/fiches/${sheet.id}`, "DELETE", undefined, true)));
  };
  return (
    <>
      {action.error && <p className="form-error">{action.error}</p>}
      {opened ? (
        <SheetDetail key={opened.id} sheet={opened} canEdit={canEdit} onBack={() => setOpenId(null)} onEdit={() => setEditing(opened)} onSaved={list.setData} />
      ) : (
        <Panel
          eyebrow="Fiches"
          title={`${data.fiches.length} fiche(s)`}
          subtitle="Pour chacun : fiche de poste, fiche d'objectifs et grille de compétences. Les trois se complètent librement."
          actions={<>
            {data.fiches.length > 0 && <button className="outline-button small" onClick={() => void sheetsPdf(data.fiches, ["poste", "objectifs"]).catch(failed)}><Printer size={14} aria-hidden="true" /> Imprimer pour tous</button>}
            {canEdit && <button className="primary-button compact" onClick={() => setEditing("new")}><Plus size={15} aria-hidden="true" /> Nouvelle fiche</button>}
          </>}
        >
          <div className="table-wrap">
            <table>
              <thead><tr><th>Personne</th><th>Compte</th><th>Missions</th><th>Objectifs</th><th>Compétences</th><th /></tr></thead>
              <tbody>
                {data.fiches.map((sheet) => {
                  const linked = account(sheet);
                  return (
                    <tr key={sheet.id}>
                      <td className="strong-cell">{sheet.titulaire === NO_HOLDER ? <Badge tone="wait">À renseigner</Badge> : sheet.titulaire}<small className="cell-detail">{sheet.fonction}</small></td>
                      <td>{linked ? [linked.prenom, linked.nom].filter(Boolean).join(" ") : <Badge tone="wait">Sans compte</Badge>}</td>
                      {KINDS.map((kind) => <td key={kind}>{sheet[kind].reduce((total, section) => total + section.lignes.length, 0)}</td>)}
                      <td className="action-group">
                        <button className="row-action" onClick={() => setOpenId(sheet.id)}>Ouvrir</button>
                        <button className="row-action" onClick={() => void sheetsPdf([sheet], ["poste", "objectifs"]).catch(failed)}>PDF</button>
                        {canEdit && <button className="row-action icon-action danger-row-action" title="Retirer" aria-label={`Retirer la fiche de ${sheet.titulaire}`} disabled={action.busy} onClick={() => void remove(sheet)}><Trash2 size={15} aria-hidden="true" /></button>}
                      </td>
                    </tr>
                  );
                })}
                {!data.fiches.length && <Empty columns={6}>Aucune fiche pour l&apos;instant.</Empty>}
              </tbody>
            </table>
          </div>
          {!data.fiches.length && canEdit && (
            <div className="form-actions"><button className="primary-button compact" disabled={action.busy} onClick={() => void prepare()}>Préparer les fiches par poste</button></div>
          )}
        </Panel>
      )}
      {editing && <IdentityForm sheet={editing === "new" ? null : editing} data={data} onClose={() => setEditing(null)} onSaved={saved} />}
    </>
  );
}

// ---------- Campagnes ----------

function CampaignForm({ campaign, onClose, onSaved }: { campaign: FullCampaign | null; onClose: () => void; onSaved: (list: FullCampaign[]) => void }) {
  const form = useForm({ periode: campaign?.periode ?? (new Date().getMonth() >= 2 && new Date().getMonth() <= 7 ? "MI_ANNEE" : "FIN_ANNEE"), annee: String(campaign?.annee ?? new Date().getFullYear()), dateDebut: campaign?.dateDebut.slice(0, 10) ?? today(), dateFin: campaign?.dateFin.slice(0, 10) ?? "" });
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const { dateDebut, dateFin } = form.values;
      onSaved(await send<FullCampaign[]>(campaign ? `${BASE}/campagnes/${campaign.id}` : `${BASE}/campagnes`, campaign ? "PATCH" : "POST", campaign ? { dateDebut, dateFin } : form.values, true));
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
        <p className="panel-subtitle">Entre ces deux dates comprises, chacun remplit son auto-évaluation. Ensuite, elle se ferme toute seule.</p>
        {action.error && <p className="form-error">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} label={campaign ? "Enregistrer" : "Ouvrir la campagne"} />
      </form>
    </Modal>
  );
}

function EvaluationEditor({ record, canEdit, onChange }: { record: EvaluationRecord; canEdit: boolean; onChange: (record: EvaluationRecord) => void }) {
  const closed = record.campagne.etat === "CLOTUREE";
  // Sans compte, l'auto-évaluation se fait sur papier et se recopie ici.
  const paper = !record.compteLie && !record.employeLe && record.campagne.etat === "EN_COURS";
  const canMark = canEdit && !closed && (record.employeLe !== null || record.campagne.etat === "TERMINEE");
  const editing = canEdit && (paper || canMark);
  const [marks, setMarks] = useState(paper ? record.notesEmploye : record.notesResponsable);
  const [comment, setComment] = useState((paper ? record.commentaireEmploye : record.commentaireResponsable) ?? "");
  const [grid, setGrid] = useState<EvaluationRecord["grille"] | null>(null);
  const action = useAction();
  const missing = missingMarks(marks, record.grille);
  const save = (finish: boolean) =>
    action.run(async () => {
      onChange(await send<EvaluationRecord>(`${BASE}/evaluations/${record.id}/${paper ? "fiche-papier" : "responsable"}`, "PUT", { notes: marks, commentaire: comment, terminer: finish }, true));
      toast(finish ? (paper ? "Auto-évaluation enregistrée." : "Évaluation terminée : la personne voit votre note.") : "Brouillon enregistré.");
    });
  const saveGrid = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      onChange(await send<EvaluationRecord>(`${BASE}/evaluations/${record.id}/grille`, "PUT", { grille: grid }, true));
      toast("Grille enregistrée pour cette personne.");
    });
  };
  const own = average(record.notesEmploye, record.grille);
  return (
    <Panel
      eyebrow={campaignTitle(record.campagne)}
      title={<>{record.titulaire} <CampaignBadge campaign={record.campagne} /></>}
      subtitle={
        paper ? "Cette personne n'a pas de compte : recopiez les notes de sa fiche papier."
          : record.employeLe ? `${record.fonction} · auto-évaluation envoyée le ${formatDate(record.employeLe)}${own === null ? "" : ` · sa moyenne : ${number(own)} / 10`}`
            : `${record.fonction} · auto-évaluation pas encore envoyée`
      }
      actions={<>
        {canEdit && !closed && !grid && <button className="outline-button small" onClick={() => setGrid(record.grille)}><Pencil size={14} aria-hidden="true" /> Ajouter des questions</button>}
        <button className="outline-button small" onClick={() => void evaluationsPdf([record], true).catch(failed)}><Printer size={14} aria-hidden="true" /> Vierge</button>
        <button className="outline-button small" disabled={!record.employeLe && !record.responsableLe} onClick={() => void evaluationsPdf([record], false).catch(failed)}><Printer size={14} aria-hidden="true" /> Remplie</button>
      </>}
    >
      {grid ? (
        <form className="entity-form" onSubmit={saveGrid}>
          <p className="panel-subtitle">Ces changements ne concernent que cette personne, dans cette campagne. Une question ajoutée rouvre son auto-évaluation : elle devra la noter.</p>
          <SectionsEditor sections={grid} onChange={setGrid} lineLabel="Question" />
          {action.error && <p className="form-error">{action.error}</p>}
          <FormActions busy={action.busy} onCancel={() => setGrid(null)} label="Enregistrer la grille" />
        </form>
      ) : (
        <>
          <MarksGrid sections={record.grille} marks={marks} onChange={editing ? setMarks : undefined} other={paper ? undefined : record.notesEmploye} otherLabel="Sa note" />
          <div className="entity-form">
            {!paper && record.commentaireEmploye && <p className="marks-other">Son commentaire : {record.commentaireEmploye}</p>}
            {(editing || comment) && <label>{paper ? "Commentaire de la personne" : "Commentaire du responsable"}<textarea rows={3} maxLength={2000} disabled={!editing} value={comment} onChange={(event) => setComment(event.target.value)} /></label>}
            {record.responsableLe && <p className="panel-subtitle">Évaluation terminée le {formatDate(record.responsableLe)} par {record.responsableParNom}.</p>}
            {action.error && <p className="form-error">{action.error}</p>}
            {editing && (
              <div className="form-actions">
                <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void save(false)}>Enregistrer le brouillon</button>
                <button type="button" className="primary-button compact" disabled={action.busy || missing > 0} title={missing ? `${missing} question(s) sans note` : undefined} onClick={() => void save(true)}>{missing ? `${missing} question(s) à noter` : paper ? "Valider l'auto-évaluation" : "Terminer l'évaluation"}</button>
              </div>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

function EvaluationDetail({ id, canEdit, onBack }: { id: string; canEdit: boolean; onBack: () => void }) {
  const record = useLoad<EvaluationRecord>(`${BASE}/evaluations/${id}`);
  const [version, setVersion] = useState(0);
  return (
    <>
      <HubBack label="Campagnes" onBack={onBack} />
      {record.error && <p className="form-error">{record.error}</p>}
      {!record.data && !record.error && <LoadingBlock />}
      {record.data && <EvaluationEditor key={version} record={record.data} canEdit={canEdit} onChange={(next) => { record.setData(next); setVersion((current) => current + 1); }} />}
    </>
  );
}

function CampaignsPanel({ canEdit, refreshSignal }: { canEdit: boolean; refreshSignal: number }) {
  const list = useLoad<FullCampaign[]>(`${BASE}/campagnes`, refreshSignal);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<FullCampaign | "new" | null>(null);
  const action = useAction();
  if (openId) return <EvaluationDetail id={openId} canEdit={canEdit} onBack={() => { setOpenId(null); list.reload(); }} />;
  const post = (campaign: FullCampaign, path: string, done: string) =>
    action.run(async () => { list.setData(await send<FullCampaign[]>(`${BASE}/campagnes/${campaign.id}/${path}`, "POST", {}, true)); toast(done); });
  const close = async (campaign: FullCampaign) => {
    const waiting = campaign.evaluations.filter((item) => !item.responsableLe).length;
    if (!(await askConfirm({ title: `Clôturer « ${campaignTitle(campaign)} » ?`, message: waiting ? `${waiting} évaluation(s) ne sont pas terminées. Plus aucune note ne pourra changer.` : "Plus aucune note ne pourra changer.", confirmLabel: "Clôturer", danger: true }))) return;
    void post(campaign, "cloturer", "Campagne clôturée.");
  };
  const printAll = (campaign: FullCampaign, blank: boolean) =>
    void printTask("Préparation des évaluations…", async () => {
      const records = await apiFetch<EvaluationRecord[]>(`${BASE}/campagnes/${campaign.id}/evaluations`, { skipCache: true });
      const kept = blank ? records : records.filter((item) => item.employeLe || item.responsableLe);
      if (!kept.length) throw new Error("Aucune évaluation remplie pour l'instant.");
      await evaluationsPdf(kept, blank);
    }).catch(failed);
  return (
    <>
      {(list.error || action.error) && <p className="form-error">{action.error || list.error}</p>}
      {canEdit && <div className="report-toolbar"><button className="primary-button compact" onClick={() => setEditing("new")}><Plus size={15} aria-hidden="true" /> Ouvrir une campagne</button></div>}
      {!list.data && !list.error && <LoadingBlock />}
      {list.data && !list.data.length && <Panel title="Aucune campagne"><p className="empty-state">Ouvrez une campagne en milieu et en fin d&apos;année : chacun pourra alors s&apos;évaluer.</p></Panel>}
      {list.data?.map((campaign) => (
        <Panel
          key={campaign.id}
          eyebrow={`Du ${formatDate(campaign.dateDebut)} au ${formatDate(campaign.dateFin)}`}
          title={<>{campaignTitle(campaign)} <CampaignBadge campaign={campaign} /></>}
          subtitle={`${campaign.evaluations.filter((item) => item.employeLe).length} auto-évaluation(s) reçue(s) et ${campaign.evaluations.filter((item) => item.responsableLe).length} évaluation(s) terminée(s) sur ${campaign.evaluations.length}`}
          actions={<>
            <button className="outline-button small" onClick={() => printAll(campaign, true)}><Printer size={14} aria-hidden="true" /> Grilles vierges</button>
            <button className="outline-button small" onClick={() => printAll(campaign, false)}><Printer size={14} aria-hidden="true" /> Grilles remplies</button>
            {canEdit && campaign.statut !== "CLOTUREE" && <>
              <button className="outline-button small" onClick={() => setEditing(campaign)}>Dates</button>
              <button className="outline-button small" disabled={action.busy} title="Ajoute à la campagne les personnes dont la fiche a été créée depuis" onClick={() => void post(campaign, "completer", "Les nouvelles fiches ont rejoint la campagne.")}>Ajouter les nouveaux</button>
              <button className="outline-button small" disabled={action.busy} onClick={() => void close(campaign)}>Clôturer</button>
            </>}
            {canEdit && campaign.statut === "CLOTUREE" && <button className="outline-button small" disabled={action.busy} onClick={() => void post(campaign, "rouvrir", "Campagne rouverte.")}>Rouvrir</button>}
          </>}
        >
          <div className="table-wrap">
            <table>
              <thead><tr><th>Personne</th><th>Questions</th><th>Auto-évaluation</th><th>Responsable</th><th /></tr></thead>
              <tbody>
                {campaign.evaluations.map((item) => (
                  <tr key={item.id}>
                    <td className="strong-cell">{item.titulaire}<small className="cell-detail">{item.fonction}{item.compteLie ? "" : " · sans compte"}</small></td>
                    <td>{item.questions}</td>
                    <td>{item.employeLe ? <Badge tone="ok">{number(item.moyenneEmploye)} / 10</Badge> : <Badge tone="wait">En attente</Badge>}</td>
                    <td>{item.responsableLe ? <Badge tone="ok">{number(item.moyenneResponsable)} / 10</Badge> : <Badge tone={item.employeLe ? "bad" : "off"}>{item.employeLe ? "À noter" : "En attente"}</Badge>}</td>
                    <td className="action-group"><button className="row-action" onClick={() => setOpenId(item.id)}>Ouvrir</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ))}
      {editing && <CampaignForm campaign={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={(next) => { list.setData(next); setEditing(null); }} />}
    </>
  );
}

type Tab = "fiches" | "campagnes";

// Fiches de poste et d'objectifs du personnel, et campagnes d'évaluation.
export function StaffEvaluationPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const [tab, setTab] = useState<Tab>("fiches");
  const canEdit = hasAccess(user, "evaluations", "edit");
  return (
    <div className="content-scroll">
      <PageIntro eyebrow="Ressources humaines" title="Évaluation du personnel" text="Les fiches de poste et d'objectifs de chacun, puis deux campagnes par an : la personne se note de 1 à 10, le responsable donne sa note et son commentaire." />
      <Tabs label="Rubrique" value={tab} onChange={setTab} tabs={[["fiches", "Fiches"], ["campagnes", "Campagnes d'évaluation"]]} />
      {tab === "fiches" ? <SheetsPanel canEdit={canEdit} refreshSignal={refreshSignal} /> : <CampaignsPanel canEdit={canEdit} refreshSignal={refreshSignal} />}
    </div>
  );
}
