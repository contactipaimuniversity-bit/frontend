"use client";

import { useState } from "react";
import { FileText, IdCard, KeyRound, PencilLine, Printer, Repeat } from "lucide-react";
import { BlockView, BlockWindow, MarkForm, MarkTable, MarksBody } from "@/components/evaluation-kit";
import { askConfirm, toast } from "@/components/feedback";
import { AccountWindow } from "@/components/staff-windows";
import { ActionMenu, BackButton, FormActions, LoadingBlock, MenuAction, Modal, PillChoice, send, useAction, useLoad, useLocationSearch, useSection } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { evaluationsPdf, sheetsPdf } from "@/lib/evaluation-pdf";
import { BLOCKS, Board, EVALUATIONS, EvaluationRecord, KINDS, Member, SheetKind, average, hasQuestions, outOfTen, roundName, roundTitle } from "@/lib/evaluations";
import { printTask } from "@/lib/print-progress";
import { navigateTo, pathForEmployee, pathForEvaluation, pathForView, replaceAddress } from "@/lib/routes";
import { Staff, dayWords, jobOf } from "@/lib/staff";
import { User } from "@/lib/types";
import { de } from "@/lib/words";

// Une personne à évaluer : ses notes, et les missions ou questions sur
// lesquelles on la note. Tout se fait sur cette page.

const LIST_PATH = pathForView("Évaluation du personnel");
type Tab = "notes" | "questions";
const TABS: Array<[Tab, string]> = [["notes", "Notes"], ["questions", "Missions et questions"]];

export function EvaluationSheetPage({ id, user, refreshSignal, onChanged }: { id: string; user: User | null; refreshSignal: number; onChanged: () => void }) {
  const list = useLoad<Board>(EVALUATIONS, refreshSignal);
  const canEdit = hasAccess(user, "evaluations", "edit");
  const [tab, openTab] = useSection(TABS.map(([key]) => key), true);
  const wanted = new URLSearchParams(useLocationSearch()).get("evaluation");
  const [account, setAccount] = useState(false);
  const [version, setVersion] = useState(0);
  const board = list.data;
  const member = board?.personnel.find((item) => item.employeId === id);
  if (!board || !member)
    return (
      <div className="content-scroll sheet narrow">
        <BackButton to={LIST_PATH} />
        {board ? <p className="notice warn">Cette personne n&apos;est pas dans la liste : elle a quitté l&apos;école, ou elle est payée à l&apos;heure de cours.</p> : list.error ? <p className="notice warn">{list.error}</p> : <LoadingBlock lines={7} />}
      </div>
    );
  const saved = (next: Board) => { list.setData(next); onChanged(); };
  const history = board.campagnes.flatMap((round) => round.evaluations.filter((evaluation) => evaluation.employeId === id).map((evaluation) => ({ round, evaluation })));
  const current = history.find(({ evaluation }) => evaluation.id === wanted) ?? history[0];
  const others = history.filter((item) => item !== current);
  const more: MenuAction[] = [
    ...(member.poste.length || member.objectifs.length ? [{ label: "Imprimer sa fiche de poste", hint: "Missions et objectifs, à faire signer", icon: FileText, onClick: () => void printTask("Préparation de la fiche de poste…", () => sheetsPdf([member], ["poste", "objectifs"])).catch(() => undefined) }] : []),
    ...(hasAccess(user, "hr") ? [{ label: "Voir sa fiche d'employé", hint: "Contrat, paye, congés et papiers", icon: IdCard, onClick: () => navigateTo(pathForEmployee(id)) }] : []),
    ...(user?.role === "admin" ? [{ label: "Choisir son compte", hint: "Pour donner ses notes dans le logiciel", icon: KeyRound, onClick: () => setAccount(true) }] : []),
  ];
  const questions = <Questions member={member} board={board} canEdit={canEdit} running={Boolean(current && ["A_VENIR", "EN_COURS"].includes(current.round.etat) && !current.evaluation.responsableLe)} onSaved={(next) => { saved(next); setVersion(version + 1); }} />;
  return (
    <div className="content-scroll sheet narrow">
      <BackButton to={LIST_PATH} />
      <header className="sheet-head">
        <span className="sheet-photo sheet-letters" aria-hidden="true">{member.titulaire.split(/\s+/).slice(0, 2).map((word) => word[0]).join("")}</span>
        <div className="sheet-who"><h1>{member.titulaire}</h1><p>{jobOf(member)}</p></div>
        <div className="sheet-actions"><ActionMenu label="Autres actions" actions={more} /></div>
      </header>
      {current && !member.moi && (
        <nav className="page-tabs" aria-label={`Évaluation ${de(member.titulaire)}`}>
          <div className="page-tabs-list">{TABS.map(([key, label]) => <button key={key} type="button" className={`page-tab${key === tab ? " current" : ""}`} aria-current={key === tab ? "page" : undefined} onClick={() => openTab(key)}>{label}</button>)}</div>
        </nav>
      )}
      {member.moi && current
        ? <p className="notice"><span>C&apos;est votre évaluation : une autre personne responsable vous note.</span><button type="button" className="primary-button compact" onClick={() => navigateTo(pathForView("Mon évaluation"))}>Ouvrir mon évaluation</button></p>
        : current && tab === "notes" ? (
          <section className="sheet-part">
            <h2>{roundTitle(current.round)}</h2>
            <Notes key={current.evaluation.id} id={current.evaluation.id} canEdit={canEdit} admin={user?.role === "admin"} signal={refreshSignal + version} onAccount={() => setAccount(true)} onChanged={() => { list.reload(); onChanged(); }} />
            {others.length > 0 && (
              <details className="sheet-more">
                <summary>Voir ses autres évaluations</summary>
                <ul className="unit-lines money">
                  {others.map(({ round, evaluation }) => <li key={evaluation.id}><span><strong>{roundName(round)}</strong><small>{outOfTen(evaluation.moyenneResponsable)}</small></span><button type="button" className="link-button" onClick={() => replaceAddress(pathForEvaluation(id, evaluation.id))}>Ouvrir</button></li>)}
                </ul>
              </details>
            )}
          </section>
        ) : questions}
      {account && <Account id={id} onClose={() => setAccount(false)} onSaved={() => { list.reload(); setVersion(version + 1); }} />}
    </div>
  );
}

/** Le compte se choisit sur la fiche d'employé : on la lit, puis la même fenêtre s'ouvre ici. */
function Account({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: () => void }) {
  const staff = useLoad<Staff>(`/rh/employes/${id}`);
  if (staff.data) return <AccountWindow staff={staff.data} onClose={onClose} onSaved={onSaved} />;
  return <Modal title="Choisir son compte" onClose={onClose}>{staff.error ? <p className="notice warn">{staff.error}</p> : <LoadingBlock />}</Modal>;
}

// ---------- Ses notes ----------

function Notes({ id, canEdit, admin, signal, onAccount, onChanged }: { id: string; canEdit: boolean; admin: boolean; signal: number; onAccount: () => void; onChanged: () => void }) {
  const load = useLoad<EvaluationRecord>(`${EVALUATIONS}/evaluations/${id}`, signal);
  const [again, setAgain] = useState(false);
  const record = load.data;
  if (!record) return load.error ? <p className="notice warn">{load.error}</p> : <LoadingBlock lines={6} />;
  const { etat, dateDebut, dateFin } = record.campagne;
  const closed = etat === "CLOTUREE";
  const finished = record.responsableLe !== null && !again;
  const paper = !record.compteLie && !record.employeLe && etat === "EN_COURS";
  const theirs = record.employeLe !== null;
  const canMark = canEdit && !closed && !finished && (theirs || etat === "TERMINEE");
  const write = (side: "fiche-papier" | "responsable") => async (body: MarksBody) => {
    load.setData(await send<EvaluationRecord>(`${EVALUATIONS}/evaluations/${id}/${side}`, "PUT", body, true));
    if (!body.terminer) return;
    toast(side === "responsable" ? `L'évaluation ${de(record.titulaire)} est terminée.` : "Ses notes sont enregistrées. À vous de noter.");
    setAgain(false);
    onChanged();
  };
  const print = <button type="button" className="secondary-button" onClick={() => void printTask("Préparation de la feuille…", () => evaluationsPdf([record], "auto")).catch(() => undefined)}><Printer size={18} aria-hidden="true" /> {theirs || record.responsableLe ? "Imprimer" : "Imprimer sa feuille"}</button>;
  const other = { label: "Sa note", marks: record.notesEmploye };

  if (paper)
    return (
      <>
        <div className="notice">
          <span>{record.titulaire} n&apos;a pas de compte dans le logiciel. Imprimez sa feuille, faites-la remplir, puis recopiez ses notes ici.</span>
          {print}
          {admin && <button type="button" className="link-button" onClick={onAccount}>Choisir son compte</button>}
        </div>
        {canEdit && <MarkForm key="papier" id={`${id}:papier`} sections={record.grille} notes={record.notesEmploye} comment={record.commentaireEmploye} label="Sa note" commentLabel="Sa remarque (facultatif)" finishLabel="Passer à vos notes" onWrite={write("fiche-papier")} />}
      </>
    );
  if (canMark)
    return (
      <>
        <p className="quiet-note">{theirs ? "Donnez une note de 1 à 10 à chaque question." : `${record.titulaire} n'a pas envoyé ses notes à temps. Vous pouvez noter quand même.`}</p>
        {theirs && record.commentaireEmploye && <p className="notice"><span>Sa remarque : {record.commentaireEmploye}</span></p>}
        <MarkForm key="responsable" id={`${id}:responsable`} sections={record.grille} notes={record.notesResponsable} comment={record.commentaireResponsable} label="Votre note" other={theirs ? other : undefined} commentLabel="Votre remarque (facultatif)" finishLabel="Terminer son évaluation"
          beforeFinish={() => askConfirm({ title: `Terminer l'évaluation ${de(record.titulaire)} ?`, message: record.compteLie ? "Vos notes et vos remarques lui seront montrées." : "Vous pourrez ensuite l'imprimer et la faire signer.", confirmLabel: "Terminer" })}
          onWrite={write("responsable")} />
      </>
    );
  if (record.responsableLe)
    return (
      <>
        <p className="big-money"><strong>{outOfTen(average(record.notesResponsable, record.grille))}</strong>{theirs && ` · sa propre note : ${outOfTen(average(record.notesEmploye, record.grille))}`}</p>
        <p className="quiet-note">Noté le {dayWords(record.responsableLe)}{record.responsableParNom ? ` par ${record.responsableParNom}` : ""}.</p>
        <div className="sheet-links">{print}{canEdit && !closed && <button type="button" className="secondary-button" onClick={() => setAgain(true)}><PencilLine size={18} aria-hidden="true" /> Corriger les notes</button>}</div>
        {record.commentaireResponsable && <p className="notice"><span>Remarque du responsable : {record.commentaireResponsable}</span></p>}
        {record.commentaireEmploye && <p className="notice"><span>Sa remarque : {record.commentaireEmploye}</span></p>}
        <MarkTable sections={record.grille} sides={[...(theirs ? [other] : []), { label: "Note du responsable", marks: record.notesResponsable }]} />
      </>
    );
  return (
    <>
      <p className="notice">
        <span>{etat === "A_VENIR" ? `L'évaluation commence le ${dayWords(dateDebut)}.` : closed ? "L'évaluation est terminée : cette personne n'a pas été notée." : theirs ? "Ses notes sont envoyées. Le responsable ne l'a pas encore notée." : `${record.titulaire} n'a pas encore envoyé ses notes. Vous pourrez noter dès que ce sera fait, ou après le ${dayWords(dateFin)}.`}</span>
        {!closed && !theirs && print}
      </p>
      {theirs && <MarkTable sections={record.grille} sides={[other]} />}
    </>
  );
}

// ---------- Ses missions, ses objectifs, ses questions ----------

function Questions({ member, board, canEdit, running, onSaved }: { member: Member; board: Board; canEdit: boolean; running: boolean; onSaved: (board: Board) => void }) {
  const [editing, setEditing] = useState<SheetKind | null>(null);
  const [changing, setChanging] = useState(false);
  const save = async (body: Record<string, unknown>) => onSaved(await send<Board>(`${EVALUATIONS}/fiches/${member.employeId}`, "PATCH", body, true));
  if (!hasQuestions(member))
    return (
      <section className="sheet-part">
        <h2>Sur quoi noter {member.titulaire} ?</h2>
        {canEdit ? <JobChoice member={member} board={board} label="Prendre ces questions" onSave={save} /> : <p className="quiet-note">Ses questions ne sont pas encore choisies.</p>}
      </section>
    );
  return (
    <>
      {canEdit && <p className="quiet-note">On donne une note à chaque ligne. <button type="button" className="link-button" onClick={() => setChanging(true)}><Repeat size={17} aria-hidden="true" /> Prendre celles d&apos;un autre métier</button></p>}
      {KINDS.map((kind) => (
        <section key={kind} className="sheet-part">
          <h2>{BLOCKS[kind].title}{canEdit && <button type="button" className="link-button" onClick={() => setEditing(kind)}><PencilLine size={17} aria-hidden="true" /> {member[kind].length ? "Modifier" : "Écrire"}</button>}</h2>
          {kind === "poste" && member.superieur && <p className="quiet-note">Son responsable : {member.superieur}</p>}
          <BlockView sections={member[kind]} empty="Rien d'écrit pour l'instant." />
        </section>
      ))}
      {editing && <BlockWindow kind={editing} sections={member[editing]} superior={member.superieur} people={board.personnel.filter((item) => item !== member).map((item) => item.titulaire)} note={running ? "L'évaluation en cours suivra : une ligne ajoutée demandera une note de plus." : undefined} onClose={() => setEditing(null)} onSave={save} />}
      {changing && (
        <Modal title="Prendre les questions d'un autre métier" onClose={() => setChanging(false)}>
          <JobChoice member={member} board={board} label="Remplacer ses questions" replace warning={`Ses missions, ses objectifs et ses questions seront remplacés.${running ? " Les notes déjà données dans l'évaluation en cours seront perdues." : ""}`} onCancel={() => setChanging(false)} onSave={async (body) => { await save(body); setChanging(false); }} />
        </Modal>
      )}
    </>
  );
}

function JobChoice({ member, board, label, replace = false, warning, onCancel, onSave }: { member: Member; board: Board; label: string; replace?: boolean; warning?: string; onCancel?: () => void; onSave: (body: Record<string, unknown>) => Promise<void> }) {
  const [job, setJob] = useState(member.metier);
  const action = useAction();
  return (
    <form className="entity-form" onSubmit={(event) => { event.preventDefault(); void action.run(async () => { await onSave({ modele: job, remplacer: replace }); toast("Les questions sont prêtes. Vous pouvez les changer."); }); }}>
      <PillChoice label="Choisissez le métier le plus proche du sien" value={job} choices={board.modeles.map((model) => ({ value: model.cle, label: model.fonction }))} onChange={setJob} />
      <p className="quiet-note">{warning ?? "Le système écrit ses missions, ses objectifs et ses questions. Vous pourrez tout changer ensuite."}</p>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {onCancel ? <FormActions busy={action.busy} label={label} danger={replace} onCancel={onCancel} /> : <button type="submit" className="primary-button compact" disabled={action.busy}>{action.busy ? "Un instant…" : label}</button>}
    </form>
  );
}
