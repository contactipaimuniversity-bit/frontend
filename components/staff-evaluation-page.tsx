"use client";

import { FormEvent, useState } from "react";
import { CalendarClock, ClipboardCheck, FileText, LockOpen, Printer } from "lucide-react";
import { EvaluationSheetPage } from "@/components/evaluation-sheet";
import { askConfirm, toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { ActionMenu, FormActions, LoadingBlock, MenuAction, Modal, PageActions, PillChoice, SearchBox, send, useAction, useAutoOpen, useForm, useKept, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { evaluationsPdf, sheetsPdf } from "@/lib/evaluation-pdf";
import { Board, EVALUATIONS, EvaluationRecord, FullRound, Member, Step, hasQuestions, nextRounds, outOfTen, roundName, roundTitle, stepOf, until } from "@/lib/evaluations";
import { localDay } from "@/lib/periods";
import { printTask } from "@/lib/print-progress";
import { navigateTo, pathForEvaluation, pathForView } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import { addDays, dayWords, jobOf } from "@/lib/staff";
import type { Remark } from "@/lib/students";
import { User } from "@/lib/types";

// L'évaluation du personnel : une seule liste, rangée par ce qu'il reste à
// faire. En haut, ceux qui attendent une note.

const GROUPS: Array<{ step: Step; title: string; button?: string }> = [
  { step: "noter", title: "À noter", button: "Noter" },
  { step: "feuille", title: "Feuilles à recopier", button: "Recopier ses notes" },
  { step: "attente", title: "On attend leurs notes" },
  { step: "avenir", title: "Prêts pour l'évaluation" },
  { step: "fait", title: "Déjà notés" },
  { step: "sansnote", title: "Pas notés" },
  { step: "questions", title: "Pas encore de questions", button: "Choisir ses questions" },
];
const people = (count: number) => `${count} ${count > 1 ? "personnes" : "personne"}`;

export function StaffEvaluationPage({ user, refreshSignal, personId, onChanged }: { user: User | null; refreshSignal: number; personId: string | null; onChanged: () => void }) {
  return personId
    ? <EvaluationSheetPage key={personId} id={personId} user={user} refreshSignal={refreshSignal} onChanged={onChanged} />
    : <EvaluationList user={user} refreshSignal={refreshSignal} onChanged={onChanged} />;
}

function EvaluationList({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const list = useLoad<Board>(EVALUATIONS, refreshSignal);
  const canEdit = hasAccess(user, "evaluations", "edit");
  const [roundId, setRoundId] = useKept("evaluations:laquelle", "");
  const [open, setOpen] = useState<"commencer" | "dates" | null>(null);
  const [query, setQuery] = useState("");
  const action = useAction();
  useAutoOpen("nouveau", () => { if (canEdit) setOpen("commencer"); });
  const board = list.data;
  const rounds = board?.campagnes ?? [];
  const round = rounds.find((item) => item.id === roundId) ?? rounds[0];
  const running = Boolean(round && round.etat !== "CLOTUREE");
  const saved = (next: Board) => { list.setData(next); onChanged(); };
  if (!board) return <div className="content-scroll">{list.error ? <p className="notice warn">{list.error}</p> : <LoadingBlock lines={8} />}</div>;

  const evaluationOf = (member: Member) => round?.evaluations.find((item) => item.employeId === member.employeId);
  const { rows: shown, near } = searchIn(board.personnel, query, (member) => [member.titulaire, jobOf(member)]);
  const groups = GROUPS.map((group) => ({ ...group, members: shown.filter((member) => stepOf(member, round, evaluationOf(member)) === group.step) })).filter((group) => group.members.length);
  const total = round?.evaluations.length ?? 0;
  const done = round?.evaluations.filter((item) => item.responsableLe).length ?? 0;
  const allDone = running && total > 0 && done === total;

  const item = (member: Member): ListItem<Member> => {
    const evaluation = evaluationOf(member);
    const step = stepOf(member, round, evaluation);
    const marks: Remark[] = [
      ...(member.moi ? [{ text: "C'est vous", tone: "off" as const }] : []),
      ...(step === "noter" && !evaluation?.employeLe ? [{ text: "N'a pas envoyé ses notes", tone: "wait" as const }] : []),
    ];
    return { key: member.employeId, name: member.nomListe ?? member.titulaire, detail: jobOf(member), marks, ...(step === "fait" ? { amount: outOfTen(evaluation?.moyenneResponsable ?? null) } : {}), row: member };
  };
  const openMember = (member: Member) => navigateTo(member.moi && evaluationOf(member) ? pathForView("Mon évaluation") : pathForEvaluation(member.employeId));

  const printAll = (from: FullRound, only?: Set<string>) =>
    void printTask("Préparation des feuilles…", async () => {
      const records = await apiFetch<EvaluationRecord[]>(`${EVALUATIONS}/campagnes/${from.id}/evaluations`, { skipCache: true });
      await evaluationsPdf(only ? records.filter((record) => only.has(record.id)) : records, "auto");
    }).catch(() => undefined);
  const toWrite = (round?.evaluations ?? []).filter((evaluation) => groups.find((group) => group.step === "feuille")?.members.some((member) => member.employeId === evaluation.employeId));
  const withSheet = board.personnel.filter((member) => member.poste.length || member.objectifs.length);
  const printSheets = () => void printTask("Préparation des fiches de poste…", () => sheetsPdf(withSheet, ["poste", "objectifs"])).catch(() => undefined);

  const end = async (target: FullRound) => {
    const left = target.evaluations.filter((evaluation) => !evaluation.responsableLe);
    const names = left.length > 4 ? `${left.slice(0, 3).map((evaluation) => evaluation.titulaire).join(", ")} et ${left.length - 3} autres` : left.map((evaluation) => evaluation.titulaire).join(", ");
    if (!(await askConfirm({ title: `Terminer l'${roundTitle(target).replace("É", "é")} ?`, message: `${left.length ? `${people(left.length)} ${left.length > 1 ? "n'ont" : "n'a"} pas encore vos notes : ${names}. ` : ""}Ensuite, plus aucune note ne pourra changer.`, confirmLabel: "Terminer", danger: left.length > 0 }))) return;
    void action.run(async () => { saved(await send<Board>(`${EVALUATIONS}/campagnes/${target.id}/cloturer`, "POST", {}, true)); toast("Évaluation terminée."); });
  };
  const reopen = async (target: FullRound) => {
    if (!(await askConfirm({ title: `Rouvrir l'${roundTitle(target).replace("É", "é")} ?`, message: "Vous pourrez de nouveau changer les notes.", confirmLabel: "Rouvrir" }))) return;
    void action.run(async () => { saved(await send<Board>(`${EVALUATIONS}/campagnes/${target.id}/rouvrir`, "POST", {}, true)); toast("Vous pouvez de nouveau changer les notes."); });
  };
  const more: MenuAction[] = [
    ...(round ? [{ label: "Imprimer les évaluations", hint: "Une feuille par personne, remplie ou à remplir", icon: Printer, onClick: () => printAll(round) }] : []),
    ...(withSheet.length ? [{ label: "Imprimer les fiches de poste", hint: "Missions et objectifs, à faire signer", icon: FileText, onClick: printSheets }] : []),
    ...(canEdit && round && running ? [
      { label: "Changer les dates", hint: `Chacun se note ${until(round)}`, icon: CalendarClock, onClick: () => setOpen("dates") },
      { label: "Terminer cette évaluation", hint: "Ensuite, les notes ne changent plus", icon: ClipboardCheck, onClick: () => void end(round) },
    ] : []),
    ...(canEdit && round && !running ? [{ label: "Rouvrir cette évaluation", hint: "Pour corriger une note", icon: LockOpen, onClick: () => void reopen(round) }] : []),
  ];

  const state = (name: "chacun" | "vous" | "fin") => {
    const place = allDone ? 2 : round?.etat === "TERMINEE" ? 1 : 0;
    const mine = ["chacun", "vous", "fin"].indexOf(name);
    return mine < place ? "done" : mine === place ? "now" : undefined;
  };
  return (
    <div className="content-scroll">
      <PageActions>
        <ActionMenu label="Autres actions" actions={more} />
        {canEdit && !running && board.personnel.length > 0 && <button type="button" className="primary-button compact" onClick={() => setOpen("commencer")}><ClipboardCheck size={18} aria-hidden="true" /> Commencer une évaluation</button>}
      </PageActions>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {rounds.length > 1 && (
        <div className="list-tools">
          <select aria-label="Quelle évaluation ?" value={round?.id} onChange={(event) => setRoundId(event.target.value)}>{rounds.map((option) => <option key={option.id} value={option.id}>{roundName(option)}</option>)}</select>
        </div>
      )}
      {round && running && (
        <ol className="way">
          <li className={state("chacun")} aria-current={state("chacun") === "now" ? "step" : undefined}><span>Chacun se note</span><small>{round.etat === "A_VENIR" ? `À partir du ${dayWords(round.dateDebut)}` : until(round)}</small></li>
          <li className={state("vous")} aria-current={state("vous") === "now" ? "step" : undefined}><span>Vous notez</span><small>{done} sur {total}</small></li>
          <li className={state("fin")} aria-current={state("fin") === "now" ? "step" : undefined}><span>C&apos;est terminé</span></li>
        </ol>
      )}
      {round && !running && <p className="quiet-note">{roundTitle(round)} : terminée. {people(done)} sur {total} {done > 1 ? "ont été notées" : "a été notée"}.</p>}
      {allDone && round && canEdit && <p className="notice"><span>Tout le monde est noté.</span><button type="button" className="primary-button compact" disabled={action.busy} onClick={() => void end(round)}>Terminer cette évaluation</button></p>}
      {!rounds.length && board.personnel.length > 0 && (
        <p className="notice"><span>Deux fois par an, chaque employé se donne des notes de 1 à 10, puis vous lui donnez les vôtres. Le système prépare les questions selon son travail.</span></p>
      )}
      {board.personnel.length > 12 && <div className="list-tools"><SearchBox value={query} onChange={setQuery} placeholder="Nom ou travail" near={near} /></div>}
      {!board.personnel.length && <div className="list-empty"><p>Il n&apos;y a pas encore d&apos;employé. Les professeurs payés à l&apos;heure ne sont pas évalués ici.</p>{hasAccess(user, "hr", "edit") && <button type="button" className="primary-button compact" onClick={() => navigateTo("/personnel?vue=dossiers&nouveau=1")}>Ajouter un employé</button>}</div>}
      {query && !shown.length && <div className="list-empty"><p>Personne ne correspond à « {query} ».</p></div>}
      {rounds.length
        ? groups.map((group) => (
            <section key={group.step} className="list-group">
              <h2>{group.title} <b>{group.members.length}</b>{group.step === "feuille" && round && <button type="button" className="link-button" onClick={() => printAll(round, new Set(toWrite.map((evaluation) => evaluation.id)))}><Printer size={17} aria-hidden="true" /> Imprimer leurs feuilles</button>}</h2>
              <ListRows items={group.members.map(item)} onOpen={openMember} tail={(member) => group.button && canEdit && !member.moi ? <button type="button" className="secondary-button" onClick={() => openMember(member)}>{group.button}</button> : null} empty={null} />
            </section>
          ))
        : shown.length > 0 && <ListRows items={shown.map((member) => ({ ...item(member), marks: hasQuestions(member) ? [{ text: "Questions prêtes", tone: "ok" }] : [] }))} onOpen={openMember} empty={null} />}
      {open === "commencer" && <StartWindow board={board} onClose={() => setOpen(null)} onSaved={(next) => { setRoundId(""); saved(next); setOpen(null); }} />}
      {open === "dates" && round && <DatesWindow round={round} onClose={() => setOpen(null)} onSaved={(next) => { saved(next); setOpen(null); }} />}
    </div>
  );
}

/** Laquelle, jusqu'à quand, et les questions de ceux qui n'en ont pas encore. */
function StartWindow({ board, onClose, onSaved }: { board: Board; onClose: () => void; onSaved: (board: Board) => void }) {
  const choices = nextRounds(board.campagnes).map((round) => ({ value: `${round.periode}|${round.annee}`, label: roundName(round) }));
  const [which, setWhich] = useState(choices[0]?.value ?? "");
  const form = useForm({ dateDebut: localDay(), dateFin: addDays(localDay(), 14) });
  const missing = board.personnel.filter((member) => !hasQuestions(member));
  const [jobs, setJobs] = useState<Record<string, string>>(() => Object.fromEntries(missing.map((member) => [member.employeId, member.metier])));
  const action = useAction();
  const invited = board.personnel.length - missing.filter((member) => !jobs[member.employeId]).length;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const [periode, annee] = which.split("|");
      const modeles = Object.fromEntries(Object.entries(jobs).filter(([, job]) => job));
      onSaved(await send<Board>(`${EVALUATIONS}/campagnes`, "POST", { periode, annee: Number(annee), ...form.values, modeles }, true));
      toast(`C'est parti pour ${people(invited)}.`);
    });
  };
  return (
    <Modal title="Commencer une évaluation" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <PillChoice label="Laquelle ?" value={which} choices={choices} onChange={setWhich} />
        <div className="form-grid">
          <label>Chacun se note à partir du<input required type="date" {...form.bind("dateDebut")} /></label>
          <label>Jusqu&apos;au<input required type="date" min={form.values.dateDebut} {...form.bind("dateFin")} /></label>
        </div>
        <p className="quiet-note">Chacun se note avec son compte, ou sur une feuille à imprimer. Vous notez ensuite.</p>
        {missing.length > 0 && (
          <details className="sheet-more">
            <summary>Questions choisies pour {people(missing.length)}</summary>
            <ul className="unit-lines job-lines">
              {missing.map((member) => (
                <li key={member.employeId}>
                  <span><strong>{member.nomListe ?? member.titulaire}</strong><small>{jobOf(member)}</small></span>
                  <select aria-label={`Questions pour ${member.titulaire}`} value={jobs[member.employeId]} onChange={(event) => setJobs({ ...jobs, [member.employeId]: event.target.value })}>
                    {board.modeles.map((model) => <option key={model.cle} value={model.cle}>{model.fonction}</option>)}
                    <option value="">Ne pas évaluer</option>
                  </select>
                </li>
              ))}
            </ul>
          </details>
        )}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!which || !invited} label={`Commencer pour ${people(invited)}`} onCancel={onClose} />
      </form>
    </Modal>
  );
}

function DatesWindow({ round, onClose, onSaved }: { round: FullRound; onClose: () => void; onSaved: (board: Board) => void }) {
  const form = useForm({ dateDebut: round.dateDebut.slice(0, 10), dateFin: round.dateFin.slice(0, 10) });
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => { onSaved(await send<Board>(`${EVALUATIONS}/campagnes/${round.id}`, "PATCH", form.values, true)); toast("Dates changées."); });
  };
  return (
    <Modal title="Changer les dates" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <div className="form-grid">
          <label>Chacun se note à partir du<input required type="date" {...form.bind("dateDebut")} /></label>
          <label>Jusqu&apos;au<input required type="date" min={form.values.dateDebut} {...form.bind("dateFin")} /></label>
        </div>
        <p className="quiet-note">Après cette date, on ne peut plus se donner de notes, mais vous pouvez encore noter.</p>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}
