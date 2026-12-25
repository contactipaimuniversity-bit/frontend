"use client";

import { FormEvent, useState } from "react";
import { Award, FileText, ListOrdered, Printer, Undo2, UserRound } from "lucide-react";
import { NoYear, YearModal } from "@/components/academic-structure-page";
import { askReason, toast } from "@/components/feedback";
import { BirthModal } from "@/components/person-fields";
import { RetakesList } from "@/components/retakes-list";
import { ListItem, ListRows } from "@/components/student-rows";
import { SubjectsWindow } from "@/components/subjects-editor";
import { ActionMenu, BackButton, Facts, Filters, FormActions, LoadingBlock, Modal, SearchBox, number, personName, send, useAction, useAutoOpen, useKept, useLoad } from "@/components/ui-kit";
import { canOpenSheet, hasAccess } from "@/lib/access";
import { semesterCompensated } from "@/lib/pdf-docs";
import { Board, ClassLine, Held, Missing, ResultLine, Results, STEP_TITLES, Step, YearDocument, decisionMark, periodName, printMinutes, printReports, printResultList, printYearDocuments, rankText, stepOf, usualPeriod } from "@/lib/results";
import { navigateTo, pathForGrades, pathForResults, pathForStudent, pathForView, queryParam, replaceAddress } from "@/lib/routes";
import type { AcademicYear } from "@/lib/school";
import { searchIn } from "@/lib/search-match";
import type { Remark } from "@/lib/students";
import { User, formatDate } from "@/lib/types";
import { de } from "@/lib/words";

// Les bulletins et les résultats : choisir la classe, voir ce qui manque, valider,
// imprimer, puis inscrire les étudiants pour l'année suivante.

const HOME = pathForView("Délibérations");

export function ResultsPage({ user, refreshSignal, classId }: { user: User | null; refreshSignal: number; classId: string | null }) {
  return classId ? <ClassResults key={classId} classId={classId} user={user} signal={refreshSignal} /> : <ResultsHome user={user} signal={refreshSignal} />;
}

// ---------- Toutes les classes ----------

const VIEWS = [{ value: "1", label: "Semestre 1" }, { value: "2", label: "Semestre 2" }, { value: "0", label: "Année entière" }, { value: "rattrapage", label: "Matières à rattraper" }] as const;
type View = (typeof VIEWS)[number]["value"];

function ResultsHome({ user, signal }: { user: User | null; signal: number }) {
  const [yearId, setYearId] = useKept("resultats:annee", "");
  const [chosen, setView] = useKept<View | "">("resultats:vue", "");
  const board = useLoad<Board>(`/deliberations${yearId ? `?anneeId=${yearId}` : ""}`, signal);
  useAutoOpen("voir", (wanted) => setView(VIEWS.find((item) => item.value === wanted)?.value ?? ""));
  useAutoOpen("annee", setYearId);
  const data = board.data;
  const view = chosen || (data ? (String(usualPeriod(data.classes)) as View) : "1");
  const period = Number(view);
  const lines = (data?.classes ?? []).map((line) => ({ line, ...stepOf(line, period) }));
  const row = ({ line, mark }: { line: ClassLine; mark: Remark }): ListItem<ClassLine> => ({ key: line.id, name: line.nom, detail: `${line.filiere}, ${line.effectif > 1 ? `${line.effectif} étudiants` : line.effectif ? "1 étudiant" : "aucun étudiant"}`, marks: [mark], row: line });
  return (
    <div className="content-scroll">
      <div className="list-tools">
        <Filters label="Résultats" value={view} onChange={setView} choices={VIEWS} />
        {view !== "rattrapage" && (data?.annees.length ?? 0) > 1 && (
          <select aria-label="Année" value={data!.annee?.id ?? ""} onChange={(event) => setYearId(event.target.value)}>{data!.annees.map((year) => <option key={year.id} value={year.id}>{year.libelle}</option>)}</select>
        )}
      </div>
      {view === "rattrapage" ? <RetakesList canEdit={hasAccess(user, "deliberations", "edit")} signal={signal} /> : !data ? board.error ? <p className="notice warn">{board.error}</p> : <LoadingBlock lines={7} /> : !data.annee ? <NoYear user={user} onOpened={board.reload} /> : !lines.length ? (
        <div className="list-empty"><p>Il n&apos;y a pas encore de classe cette année.</p>{hasAccess(user, "academics", "edit") && <button type="button" className="primary-button compact" onClick={() => navigateTo(`${pathForView("Classes et étudiants")}?nouveau=1`)}>Créer une classe</button>}</div>
      ) : (["prets", "a-finir", "valides", "vides"] as Step[]).map((step) => {
        const group = lines.filter((item) => item.step === step);
        return group.length ? (
          <section key={step} className="list-group">
            <h2>{STEP_TITLES[step]} <b>{group.length}</b></h2>
            <ListRows faces={false} onOpen={(line) => navigateTo(pathForResults(line.id, period))} items={group.map(row)} empty={null} />
          </section>
        ) : null;
      })}
    </div>
  );
}

// ---------- Une classe ----------

type Open = "valider" | "suite" | "matieres" | null;

function ClassResults({ classId, user, signal }: { classId: string; user: User | null; signal: number }) {
  const [period, setPeriod] = useState(() => Number(queryParam("semestre") ?? 1));
  const loaded = useLoad<Results>(`/deliberations/classes/${classId}/semestres/${period}`, signal);
  const [open, setOpen] = useState<Open>(null);
  const [student, setStudent] = useState<ResultLine | null>(null);
  const [held, setHeld] = useState<Held>([]);
  const [query, setQuery] = useState("");
  const action = useAction();
  const about = loaded.data?.classe;
  const data = loaded.data?.semestre === period ? loaded.data : null;
  const validated = data?.statut === "CLOTUREE";
  const canEdit = hasAccess(user, "deliberations", "edit") && !about?.anneeCloturee;
  const show = (next: number) => { setPeriod(next); setQuery(""); action.setError(""); replaceAddress(pathForResults(classId, next)); };
  const print = (work: () => Promise<Held | unknown>) => action.run(async () => { const result = await work(); if (Array.isArray(result)) setHeld(result as Held); });
  const yearPaper = (kind: YearDocument) => () => void print(() => printYearDocuments(data!, kind));
  const reopen = async () => {
    const both = Boolean(data?.anneeValidee);
    const motif = await askReason({ title: `Rouvrir les résultats ${period === 0 ? "de l'année" : `du semestre ${period}`} ?`, message: `${both ? "Ceux de l'année seront rouverts aussi, car ils en dépendent. " : ""}Les notes pourront changer. Il faudra valider de nouveau, puis réimprimer les bulletins.`, confirmLabel: "Rouvrir", danger: true, reason: { label: "Pourquoi ?", minLength: 10, placeholder: "Une note à corriger en…" } });
    if (motif) void action.run(async () => { loaded.setData(await send<Results>(`/deliberations/classes/${classId}/semestres/${period}/rouvrir`, "POST", { motif, ...(both ? { avecAnnee: true } : {}) }, true)); toast(both ? `Les résultats du semestre ${period} et de l'année sont rouverts.` : "Les résultats sont rouverts."); });
  };
  // Une moyenne provisoire n'a de sens que si les notes sont là.
  const visible = data && (validated || !data.manques.length || (period !== 0 && data.resultats.some((line) => line.moyenne !== null)));
  const results = visible ? [...data.resultats].sort((a, b) => (a.rang ?? 9999) - (b.rang ?? 9999) || personName(a.personne).localeCompare(personName(b.personne), "fr")) : [];
  const { rows: shown, near } = searchIn(results, query, (line) => [personName(line.personne), line.personne.matricule]);
  const row = (line: ResultLine): ListItem<ResultLine> => ({ key: line.inscriptionId, name: personName(line.personne), detail: line.rang ? `${rankText(line.rang)} sur ${results.length}` : "Pas de moyenne", side: line.moyenne === null ? "" : number(line.moyenne), marks: [decisionMark(line.decision)], row: line });
  const list = () => void print(() => printResultList(data!, (value) => number(value)));
  return (
    <div className="content-scroll sheet">
      <BackButton to={HOME} label="Bulletins et résultats" />
      {!about ? loaded.error ? <p className="notice warn">{loaded.error}</p> : <LoadingBlock lines={8} /> : (
        <>
          <header className="sheet-head">
            <div className="sheet-who"><h1>Résultats {de(about.nom)}</h1><p>{about.filiere}, année {about.annee}</p></div>
            {validated && (
              <div className="sheet-actions">
                {period === 0 && canEdit && !about.finDeCycle && <button type="button" className="primary-button compact" onClick={() => setOpen("suite")}>Inscrire pour l&apos;année suivante</button>}
                <button type="button" className={period === 0 && !about.finDeCycle ? "secondary-button" : "primary-button compact"} disabled={action.busy} onClick={() => void print(() => (period === 0 ? printYearDocuments(data!, "releve") : printReports(data!)))}><Printer size={18} aria-hidden="true" /> {period === 0 ? "Imprimer les relevés" : "Imprimer les bulletins"}</button>
                <ActionMenu label="Autres actions" actions={[
                  { label: "Imprimer la liste des résultats", hint: "Toute la classe sur une feuille", icon: ListOrdered, onClick: list },
                  { label: "Imprimer le procès-verbal", hint: "La feuille à faire signer par le jury", icon: FileText, onClick: () => void print(() => printMinutes(data!)) },
                  ...(period === 0 ? [{ label: "Imprimer les attestations", hint: "Pour qui a réussi l'année", icon: Award, onClick: yearPaper("attestation") }] : []),
                  ...(period === 0 && about.finDeCycle ? [{ label: "Imprimer les diplômes", hint: "Pour qui a fini ses études", icon: Award, onClick: yearPaper("diplome") }] : []),
                  ...(canEdit && !data?.rattrapageNote ? [{ label: "Rouvrir les résultats", hint: "Pour corriger une note", icon: Undo2, danger: true, onClick: () => void reopen() }] : []),
                ]} />
              </div>
            )}
          </header>
          <nav className="page-tabs" aria-label="Période">
            <div className="page-tabs-list">
              {[...(loaded.data!.semestres.length ? loaded.data!.semestres : [1, 2]), 0].map((value) => <button key={value} type="button" className={`page-tab${period === value ? " current" : ""}`} aria-current={period === value ? "page" : undefined} onClick={() => show(value)}>{periodName(value)}</button>)}
            </div>
          </nav>
          {action.error && !open && <p className="form-error" role="alert">{action.error}</p>}
          {!data ? loaded.error ? <p className="notice warn">{loaded.error}</p> : <LoadingBlock lines={7} /> : (
            <>
              {validated ? (
                <p className="notice"><span>Résultats validés{data.deliberation?.dateCloture ? ` le ${formatDate(data.deliberation.dateCloture)}` : ""}{data.deliberation?.president ? `. Président du jury : ${data.deliberation.president}` : ""}.{canEdit && data.rattrapageNote ? " Un rattrapage a été noté depuis : ils ne peuvent plus changer." : ""}</span></p>
              ) : data.manques.length ? (
                <MissingList missing={data.manques} user={user} canEdit={canEdit} onPeriod={show} onSubjects={() => setOpen("matieres")} onChanged={loaded.reload} />
              ) : (
                <section className="big-action">
                  <div><h2>Toutes les notes sont là</h2><p>{canEdit ? "Regardez les moyennes ci-dessous, puis validez." : "Les résultats peuvent maintenant être validés."}</p></div>
                  <div className="sheet-actions"><button type="button" className="secondary-button" disabled={action.busy} onClick={list}><Printer size={18} aria-hidden="true" /> Imprimer pour le jury</button>{canEdit && <button type="button" className="primary-button compact" onClick={() => setOpen("valider")}>Valider les résultats</button>}</div>
                </section>
              )}
              {results.length > 0 && (
                <section className="sheet-part">
                  <h2>{validated ? "Résultats" : "Moyennes provisoires"}</h2>
                  <p className="quiet-note">{summary(data)}</p>
                  {results.length > 8 && <SearchBox value={query} onChange={setQuery} placeholder="Chercher un étudiant" near={near} />}
                  <ListRows faces={false} onOpen={setStudent} items={shown.map(row)} empty={<p>Aucun étudiant à ce nom.</p>} />
                </section>
              )}
            </>
          )}
        </>
      )}
      {open === "valider" && data && <ValidateWindow data={data} onClose={() => setOpen(null)} onSaved={(next) => { loaded.setData(next); setOpen(null); }} />}
      {open === "suite" && <NextYearWindow classId={classId} user={user} onClose={() => setOpen(null)} />}
      {open === "matieres" && about && <SubjectsOf about={about} user={user} onClose={() => { setOpen(null); loaded.reload(); }} />}
      {student && data && <StudentResult line={student} data={data} validated={validated} user={user} onClose={() => setStudent(null)} onHeld={(list) => { setStudent(null); setHeld(list); }} />}
      {held.length > 0 && <HeldWindow held={held} data={data} user={user} onClose={() => setHeld([])} />}
    </div>
  );
}

const summary = ({ synthese, semestre }: Results) => {
  const { effectif, reussis, taux, moyenneClasse } = synthese;
  return `${reussis} ${reussis > 1 ? "étudiants" : "étudiant"} sur ${effectif} ${reussis > 1 ? "ont" : "a"} ${semestre === 0 ? "réussi l'année" : "validé le semestre"}${taux === null ? "" : ` (${taux} %)`}.${moyenneClasse === null ? "" : ` Moyenne de la classe : ${number(moyenneClasse)}.`}`;
};

/** Ce qu'il reste à faire avant de valider, chaque ligne avec son bouton. */
function MissingList({ missing, user, canEdit, onPeriod, onSubjects, onChanged }: { missing: Missing[]; user: User | null; canEdit: boolean; onPeriod: (period: number) => void; onSubjects: () => void; onChanged: () => void }) {
  const action = useAction();
  const [all, setAll] = useState(false);
  const canGrade = hasAccess(user, "grades");
  const ready = missing.filter((item) => item.quoi === "VALIDATION");
  const validate = (items: Missing[]) => action.run(async () => {
    try { for (const item of items) await send(`/notes/evaluations/${item.evaluationId}/valider`, "POST", undefined, true); toast(items.length > 1 ? "Les notes sont validées." : "Notes validées."); } finally { onChanged(); }
  });
  const button = (item: Missing) => {
    const go = (label: string, path: string) => <button type="button" className="secondary-button" onClick={() => navigateTo(path)}>{label}</button>;
    if (item.quoi === "VALIDATION") return canEdit && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void validate([item])}>Valider ces notes</button>;
    if (item.quoi === "NOTES") return canGrade && item.coursId && go("Mettre les notes", pathForGrades(item.coursId, item.evaluationId));
    if (item.quoi === "DEVOIR") return canGrade && item.coursId && go("Ajouter un devoir", pathForGrades(item.coursId));
    if (item.quoi === "SEMESTRE") return <button type="button" className="secondary-button" onClick={() => onPeriod(item.semestre ?? 1)}>Voir le semestre {item.semestre}</button>;
    if (item.quoi === "MATIERES") return hasAccess(user, "academics", "edit") && <button type="button" className="secondary-button" onClick={onSubjects}>Ajouter les matières</button>;
    return hasAccess(user, "academics") && go("Voir les étudiants sans classe", `${pathForView("Étudiants")}?classe=aucune`);
  };
  return (
    <section className="sheet-part">
      <h2>Ce qu&apos;il reste à faire avant de valider</h2>
      {ready.length > 1 && canEdit && <p className="notice"><span>{ready.length} devoirs ont toutes leurs notes.</span><button type="button" className="secondary-button" disabled={action.busy} onClick={() => void validate(ready)}>{action.busy ? "Un instant…" : "Les valider tous"}</button></p>}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <ul className="reason-list boxed">{missing.slice(0, all ? undefined : 8).map((item) => <li key={`${item.quoi}:${item.evaluationId ?? item.coursId ?? item.semestre ?? item.texte}`}><span>{item.texte}</span>{button(item)}</li>)}</ul>
      {missing.length > 8 && !all && <button type="button" className="link-button" onClick={() => setAll(true)}>Voir les {missing.length - 8} autres</button>}
    </section>
  );
}

function SubjectsOf({ about, user, onClose }: { about: Results["classe"]; user: User | null; onClose: () => void }) {
  const years = useLoad<AcademicYear[]>("/academique/annees");
  if (!years.data) return <Modal title={`Les matières ${de(about.nom)}`} onClose={onClose}>{years.error ? <p className="notice warn">{years.error}</p> : <LoadingBlock lines={5} />}</Modal>;
  return <SubjectsWindow classe={{ id: about.id, nom: about.nom, niveau: about.niveau, filiere: { id: about.filiereId } }} year={years.data.find((year) => year.id === about.anneeId) ?? null} user={user} onClose={onClose} />;
}

/** Valider : le jury signe, les notes ne bougent plus. */
function ValidateWindow({ data, onClose, onSaved }: { data: Results; onClose: () => void; onSaved: (next: Results) => void }) {
  // Le même jury suit souvent plusieurs classes : le dernier est proposé d'avance.
  const [president, setPresident] = useState(data.dernierJury?.president ?? "");
  const [members, setMembers] = useState(data.dernierJury?.membres ?? "");
  const [remark, setRemark] = useState("");
  const [more, setMore] = useState(Boolean(members));
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const next = await send<Results>(`/deliberations/classes/${data.classe.id}/semestres/${data.semestre}/cloturer`, "POST", { president, membres: members, observations: remark }, true);
      toast("Résultats validés. Vous pouvez imprimer.");
      onSaved(next);
    });
  };
  return (
    <Modal title={`Valider les résultats ${de(data.classe.nom)}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <p className="quiet-note">{summary(data)} Après la validation, les notes ne changent plus.</p>
        <label>Président du jury<input required minLength={3} maxLength={160} autoFocus autoComplete="off" value={president} onChange={(event) => setPresident(event.target.value)} /></label>
        {more ? (
          <>
            <label>Autres membres du jury (facultatif)<input maxLength={600} autoComplete="off" placeholder="Noms séparés par des virgules" value={members} onChange={(event) => setMembers(event.target.value)} /></label>
            <label>Remarque (facultatif)<textarea rows={2} maxLength={1000} value={remark} onChange={(event) => setRemark(event.target.value)} /></label>
          </>
        ) : <button type="button" className="link-button" onClick={() => setMore(true)}>Ajouter les autres membres du jury ou une remarque</button>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label="Valider les résultats" onCancel={onClose} />
      </form>
    </Modal>
  );
}

/** Les résultats d'un étudiant, unité par unité, et ses papiers. */
function StudentResult({ line, data, validated, user, onClose, onHeld }: { line: ResultLine; data: Results; validated: boolean; user: User | null; onClose: () => void; onHeld: (held: Held) => void }) {
  const action = useAction();
  const year = data.semestre === 0;
  const compensated = semesterCompensated(line);
  const mark = decisionMark(line.decision);
  const paper = (work: () => Promise<Held>) => void action.run(async () => { const held = await work(); if (held.length) onHeld(held); });
  return (
    <Modal title={personName(line.personne)} onClose={onClose}>
      <div className="entity-form">
        <p className="big-money"><strong>{line.moyenne === null ? "Pas de moyenne" : `${number(line.moyenne)} / 20`}</strong> <em className={`mark ${mark.tone}`}>{mark.text}</em></p>
        <Facts items={[["Rang", line.rang ? `${rankText(line.rang)} sur ${data.resultats.length}` : null], ["Mention", line.mention], ["Crédits obtenus", line.creditsTotal ? `${line.creditsAcquis} sur ${line.creditsTotal}` : null]]} />
        <ul className="unit-lines">
          {year ? (line.detail.semestres ?? []).map((item) => <li key={item.semestre}><span><strong>Semestre {item.semestre}</strong><small>{item.creditsAcquis} crédits sur {item.creditsTotal}</small></span><b>{number(item.moyenne)}</b></li>) : (line.detail.unites ?? []).map((unit) => (
            <li key={unit.code}>
              <span><strong>{unit.nom}</strong><small>{unit.acquise ? `Déjà validée en ${unit.acquise}` : unit.matieres.map((subject) => `${subject.nom} ${number(subject.moyenne)}`).join(" · ")}</small></span>
              {unit.moyenne !== null && !unit.validee && <em className={`mark ${compensated ? "wait" : "bad"}`}>{compensated ? "Rattrapée par la moyenne" : "Non validée"}</em>}
              <b>{number(unit.moyenne)}</b>
            </li>
          ))}
        </ul>
        {!validated && <p className="quiet-note">Ces résultats sont provisoires : ils peuvent changer jusqu&apos;à la validation.</p>}
        <div className="sheet-links">
          {year && validated && line.decision === "ADMIS" && <button type="button" className="link-button" disabled={action.busy} onClick={() => paper(() => printYearDocuments(data, "attestation", line.inscriptionId))}><Award size={17} aria-hidden="true" /> Imprimer son attestation</button>}
          {year && validated && data.classe.finDeCycle && line.decision === "ADMIS" && <button type="button" className="link-button" disabled={action.busy} onClick={() => paper(() => printYearDocuments(data, "diplome", line.inscriptionId))}><Award size={17} aria-hidden="true" /> Imprimer son diplôme</button>}
          {canOpenSheet(user) && <button type="button" className="link-button" onClick={() => navigateTo(pathForStudent(line.personne.id))}><UserRound size={17} aria-hidden="true" /> Voir sa fiche</button>}
        </div>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        {validated && <div className="form-actions"><button type="button" className="primary-button compact" disabled={action.busy} onClick={() => paper(() => (year ? printYearDocuments(data, "releve", line.inscriptionId) : printReports(data, line.inscriptionId)))}><Printer size={18} aria-hidden="true" /> {year ? "Imprimer son relevé" : "Imprimer son bulletin"}</button></div>}
      </div>
    </Modal>
  );
}

/** Les papiers retenus : la scolarité n'est pas payée, ou la date de naissance manque. */
function HeldWindow({ held, data, user, onClose }: { held: Held; data: Results | null; user: User | null; onClose: () => void }) {
  const [waiting, setWaiting] = useState(held);
  const [writing, setWriting] = useState<Held[number] | null>(null);
  const personOf = (id: string) => data?.resultats.find((line) => line.inscriptionId === id)?.personne.id;
  const canWrite = hasAccess(user, "people", "edit");
  if (writing) {
    return (
      <BirthModal person={{ id: personOf(writing.inscriptionId)!, prenom: writing.prenom }} label="Enregistrer et imprimer" onClose={() => setWriting(null)}
        onSaved={async () => {
          await printYearDocuments(data!, writing.papier!, writing.inscriptionId);
          const rest = waiting.filter((item) => item !== writing);
          if (rest.length) setWaiting(rest);
          else onClose();
        }} />
    );
  }
  return (
    <Modal title={waiting.length > 1 ? `${waiting.length} étudiants n'ont pas eu leur feuille` : "Un étudiant n'a pas eu sa feuille"} onClose={onClose}>
      <div className="entity-form">
        {waiting.some((item) => !item.papier) && <p className="quiet-note">Il reste de la scolarité à payer. Une fois l&apos;argent encaissé, touchez le nom dans la liste des résultats pour imprimer sa feuille.</p>}
        {waiting.some((item) => item.papier) && !canWrite && <p className="quiet-note">Demandez au secrétariat d&apos;écrire la date de naissance sur la fiche, puis imprimez de nouveau.</p>}
        <ul className="reason-list">
          {waiting.map((item) => {
            const person = personOf(item.inscriptionId);
            return (
              <li key={item.inscriptionId}>
                <span><strong>{item.nom} {item.prenom}</strong><small>{item.raison}</small></span>
                {person && (item.papier
                  ? canWrite && <button type="button" className="secondary-button" onClick={() => setWriting(item)}>Écrire la date</button>
                  : canOpenSheet(user) && <button type="button" className="secondary-button" onClick={() => navigateTo(pathForStudent(person))}>Voir sa fiche</button>)}
              </li>
            );
          })}
        </ul>
        <div className="form-actions"><button type="button" className="primary-button compact" onClick={onClose}>Compris</button></div>
      </div>
    </Modal>
  );
}

// ---------- L'année suivante ----------

type Promotion = { anneeSuivante: string; anneeSuivanteOuverte: boolean; etudiants: Array<{ inscriptionId: string; personne: ResultLine["personne"]; decision: string; niveauSuivant: string | null; dejaInscrit: boolean; creditsARattraper: number; creditsConserves: number }> };
type Candidate = Promotion["etudiants"][number];

function NextYearWindow({ classId, user, onClose }: { classId: string; user: User | null; onClose: () => void }) {
  const next = useLoad<Promotion>(`/deliberations/classes/${classId}/passage`);
  const years = useLoad<AcademicYear[]>(next.data && !next.data.anneeSuivanteOuverte ? "/academique/annees" : null);
  // Tout le monde est coché d'avance : on enlève seulement qui ne revient pas.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [opening, setOpening] = useState(false);
  const action = useAction();
  const data = next.data;
  const eligible = (data?.etudiants ?? []).filter((item) => item.niveauSuivant && !item.dejaInscrit);
  const already = (data?.etudiants ?? []).filter((item) => item.dejaInscrit).length;
  const chosen = eligible.filter((item) => !picked || picked.has(item.inscriptionId));
  const row = (item: Candidate): ListItem<Candidate> => ({
    key: item.inscriptionId, name: personName(item.personne),
    detail: `Inscription en ${item.niveauSuivant}${item.creditsARattraper ? `, ${item.creditsARattraper} crédits à rattraper` : item.creditsConserves ? `, garde ${item.creditsConserves} crédits` : ""}`,
    marks: [decisionMark(item.decision)], row: item,
  });
  const submit = () => action.run(async () => {
    const result = await send<{ creees: number; ignorees: Array<{ nom: string; raison: string }> }>(`/deliberations/classes/${classId}/reinscriptions`, "POST", { inscriptionIds: chosen.map((item) => item.inscriptionId) }, true);
    toast(`${result.creees > 1 ? `${result.creees} étudiants sont inscrits` : result.creees ? "Un étudiant est inscrit" : "Personne n'a été inscrit"} pour ${data!.anneeSuivante}.${result.ignorees.length ? ` Pas inscrits : ${result.ignorees.map((item) => `${item.nom} (${item.raison})`).join(", ")}.` : ""}`);
    onClose();
  });
  if (!data) return <Modal wide title="Inscrire pour l'année suivante" onClose={onClose}>{next.error ? <p className="notice warn">{next.error}</p> : <LoadingBlock lines={6} />}</Modal>;
  return (
    <Modal wide title={`Inscrire en ${data.anneeSuivante}`} onClose={onClose}>
      <div className="entity-form">
        {!data.anneeSuivanteOuverte ? (
          <p className="notice warn"><span>L&apos;année {data.anneeSuivante} n&apos;est pas encore ouverte.</span>{hasAccess(user, "academics", "edit") ? <button type="button" className="secondary-button" disabled={!years.data} onClick={() => setOpening(true)}>Ouvrir l&apos;année {data.anneeSuivante}</button> : <span>La scolarité doit l&apos;ouvrir.</span>}</p>
        ) : <p className="quiet-note">Chaque étudiant reçoit une nouvelle inscription, avec les pièces et les frais de son niveau. Décochez ceux qui ne reviennent pas.</p>}
        {already > 0 && <p className="quiet-note">{already > 1 ? `${already} étudiants sont déjà inscrits` : "Un étudiant est déjà inscrit"} pour {data.anneeSuivante}.</p>}
        <ListRows faces={false} items={eligible.map(row)} choice={{ chosen: new Set(chosen.map((item) => item.inscriptionId)), onChange: setPicked }} empty={<p>Il n&apos;y a plus personne à inscrire dans cette classe.</p>} />
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <div className="form-actions">
          <button type="button" className="secondary-button" disabled={action.busy} onClick={onClose}>Annuler</button>
          <button type="button" className="primary-button compact" disabled={action.busy || !chosen.length || !data.anneeSuivanteOuverte} onClick={() => void submit()}>{action.busy ? "Un instant…" : chosen.length > 1 ? `Inscrire ${chosen.length} étudiants` : "Inscrire cet étudiant"}</button>
        </div>
      </div>
      {opening && <YearModal known={years.data ?? []} onClose={() => setOpening(false)} onSaved={() => { setOpening(false); next.reload(); }} />}
    </Modal>
  );
}
