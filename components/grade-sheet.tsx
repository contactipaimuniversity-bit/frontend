"use client";

import { FormEvent, KeyboardEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { CalendarClock, Camera, EyeOff, KeyRound, ListChecks, LockOpen, Printer, Trash2, UserX } from "lucide-react";
import { AbsentPicker } from "@/components/absent-picker";
import { CameraScanner } from "@/components/camera-scanner";
import { WorkDetailsModal } from "@/components/exam-dates";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { ActionMenu, BackButton, FormActions, LoadingBlock, MenuAction, Modal, SearchBox, messageOf, personName, send, useAction, useKept, useLoad } from "@/components/ui-kit";
import { apiFetch } from "@/lib/api";
import { Copies, Grid, WORK_NAMES, noteProblem, noteText, noteValue, whenOf } from "@/lib/grades";
import { AnonymityTable, anonymitySlipsPdf, rosterPdf } from "@/lib/pdf-docs";
import { logPrint } from "@/lib/print-log";
import { printTask } from "@/lib/print-progress";
import { navigateTo, pathForGrades } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import { fileSlug } from "@/lib/words";

// La feuille de notes : un nom, une case. Entrée passe au nom suivant ; ce qui
// n'a pas été enregistré en partant l'est tout seul.

type Entry = { valeur: string; absent: boolean };
type Draft = Record<string, Entry>;
type Line = { key: string; name: string; saved: Entry };

const same = (first: Entry, second: Entry) => first.valeur === second.valeur && first.absent === second.absent;
const filled = (entry: Entry) => entry.absent || entry.valeur.trim() !== "";
const fieldId = (key: string) => `note-${key}`;
const focusOn = (key: string) => {
  const field = document.getElementById(fieldId(key)) as HTMLInputElement | null;
  field?.scrollIntoView({ block: "center" });
  field?.focus();
  field?.select();
};

export function GradeSheetPage({ courseId, evaluationId, canEdit, refreshSignal }: { courseId: string; evaluationId: string; canEdit: boolean; refreshSignal: number }) {
  const grid = useLoad<Grid>(`/notes/cours/${courseId}`, refreshSignal);
  const data = grid.data;
  const work = data?.evaluations.find((item) => item.id === evaluationId);
  const open = work?.statut === "OUVERTE";
  // Copies sans nom : tant que les notes ne sont pas validées, on ne voit que des codes.
  const coded = Boolean(work?.anonyme) && open;
  const copies = useLoad<Copies>(coded ? `/notes/evaluations/${evaluationId}/copies` : null, refreshSignal);
  const [draft, setDraft] = useKept<Draft>(`notes:${evaluationId}`, {});
  const [find, setFind] = useState("");
  const [modal, setModal] = useState<"camera" | "absents" | "details" | null>(null);
  const action = useAction();
  const list = useRef<HTMLUListElement>(null);

  const max = Number(work?.bareme ?? 20);
  const editable = canEdit && open && !data?.verrouille;
  const students = (data?.etudiants ?? []).filter((student) => !student.dispense);
  const exempt = (data?.etudiants ?? []).filter((student) => student.dispense);
  const lines: Line[] = coded
    ? (copies.data?.copies ?? []).map((copy) => ({ key: copy.code, name: copy.code, saved: { valeur: noteText(copy.valeur), absent: copy.absent } }))
    : students.map((student) => {
        const note = student.notes.find((item) => item.evaluationId === evaluationId);
        return { key: student.inscriptionId, name: personName(student.personne), saved: { valeur: noteText(note?.valeur), absent: note?.absent ?? false } };
      });
  const entryOf = (line: Line) => draft[line.key] ?? line.saved;
  const changed = Object.keys(draft).length;
  const good = Object.entries(draft).filter(([, entry]) => !noteProblem(entry.valeur, max));
  const done = lines.filter((line) => filled(entryOf(line))).length;
  const complete = lines.length > 0 && (work?.type === "RATTRAPAGE" ? done > 0 : done === lines.length);
  const canValidate = open && !data?.verrouille && (work?.anonyme ? Boolean(data?.gereAnonymat) : Boolean(data?.peutValider));

  const change = (line: Line, entry: Entry) =>
    setDraft((current) => {
      const next = { ...current, [line.key]: entry };
      if (same(entry, line.saved)) delete next[line.key];
      return next;
    });
  // Écrit les notes tapées ; celles qu'on change pendant l'envoi restent à envoyer.
  const store = async (entries: Array<[string, Entry]>) => {
    if (!entries.length) return;
    const notes = entries.map(([key, entry]) => ({ [coded ? "code" : "inscriptionId"]: key, valeur: entry.absent ? null : noteValue(entry.valeur), absent: entry.absent }));
    const saved = await send<Partial<Grid & Copies> & { _offline?: boolean }>(`/notes/evaluations/${evaluationId}/${coded ? "copies" : "notes"}`, "PUT", { notes }, true);
    const sent = new Map(entries);
    setDraft((current) => Object.fromEntries(Object.entries(current).filter(([key, entry]) => sent.get(key) !== entry)));
    if (Array.isArray(saved?.copies)) copies.setData(saved as Copies);
    else if (coded) copies.reload();
    if (Array.isArray(saved?.etudiants)) grid.setData(saved as Grid);
    else grid.reload();
    toast(saved?._offline ? "Notes gardées sur cet appareil : elles partiront au retour d'internet." : "Notes enregistrées.");
  };
  const save = () =>
    action.run(async () => {
      const wrong = Object.entries(draft).find(([, entry]) => noteProblem(entry.valeur, max));
      if (wrong) {
        setFind("");
        requestAnimationFrame(() => focusOn(wrong[0]));
        throw new Error("Une note est à corriger : elle est en rouge dans la liste.");
      }
      await store(good);
      return true;
    });

  // Partir sans avoir enregistré ne fait rien perdre.
  const keep = useEffectEvent(() => {
    if (!editable || !good.length) return;
    void store(good)
      .then(() => window.dispatchEvent(new Event("ipaim-sync-complete")))
      .catch((failure) => toast(messageOf(failure, "Vos dernières notes ne sont pas enregistrées : rouvrez la feuille."), "error"));
  });
  useEffect(() => () => keep(), []);
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  const subjectPath = pathForGrades(courseId);
  if (!data || !work)
    return (
      <div className="content-scroll sheet narrow">
        <BackButton to={subjectPath} />
        {grid.error || data ? <p className="notice warn">{grid.error || "Ce devoir n'existe plus."}</p> : <LoadingBlock lines={8} />}
      </div>
    );

  const title = work.libelle;
  const needsCodes = Boolean(data.anonymatObligatoire) && !work.anonyme && open;
  const apply = (next: Grid) => { grid.setData(next); setDraft({}); };
  // Un code de copie se tape exactement : un code voisin serait la copie de quelqu'un d'autre.
  const code = find.trim().toUpperCase().replace(/^IPAIM-?/, "");
  const named = searchIn(lines, coded ? "" : find, (line) => [line.name]);
  const shown = coded ? lines.filter((line) => line.name.includes(code)) : named.rows;

  const validate = async () => {
    if (!(await askConfirm({ title: `Valider les notes de « ${title} » ?`, message: `${work.anonyme ? "Les noms remplacent les codes. " : ""}Les notes validées ne se modifient plus. En cas d'erreur, l'administration de l'école peut les rouvrir.`, confirmLabel: "Valider les notes" }))) return;
    void action.run(async () => { apply(await send<Grid>(`/notes/evaluations/${evaluationId}/valider`, "POST", undefined, true)); toast("Notes validées."); });
  };
  const reopen = async () => {
    const motif = await askReason({ title: `Rouvrir les notes de « ${title} » ?`, message: "On pourra de nouveau les modifier. Il faudra ensuite les valider encore une fois.", confirmLabel: "Rouvrir les notes", reason: { label: "Pourquoi ?", minLength: 10, placeholder: "Exemple : erreur sur la note d'un étudiant" } });
    if (motif) void action.run(async () => { apply(await send<Grid>(`/notes/evaluations/${evaluationId}/rouvrir`, "POST", { motif }, true)); toast("Vous pouvez modifier les notes."); });
  };
  const remove = async () => {
    if (!(await askConfirm({ title: `Supprimer « ${title} » ?`, message: done ? `Ses ${done} notes seront perdues.` : "Il n'a pas encore de notes.", confirmLabel: "Supprimer", danger: true }))) return;
    void action.run(async () => {
      await send(`/notes/evaluations/${evaluationId}`, "DELETE", undefined, true);
      setDraft({});
      toast("C'est supprimé.");
      navigateTo(subjectPath);
    });
  };
  const fileName = (start: string) => `${fileSlug(`${start}-${title}-${data.cours.classeNom}`)}.pdf`;
  // Les codes : à coller sur les copies, ou la liste qui dit à qui est chaque code.
  const printCodes = (kind: "etiquettes" | "liste") =>
    action.run(() => printTask("Préparation des codes…", async () => {
      const table = await apiFetch<AnonymityTable>(`/notes/evaluations/${evaluationId}/correspondance`, { skipCache: true });
      if (kind === "etiquettes") await anonymitySlipsPdf(table, fileName("codes-a-coller"));
      else await rosterPdf({ title: "LISTE DES CODES", subtitle: `${table.matiere} · ${table.classe}`, infos: [`${table.evaluation} · à garder à l'administration`], columns: [{ label: "Code", width: 34 }, { label: "Nom et prénom", width: 100 }, { label: "Matricule", width: 46 }], rows: table.lignes.map((line) => [line.code, `${line.nom} ${line.prenom}`, line.matricule]), fileName: fileName("liste-des-codes") });
      logPrint({ typeDocument: "FICHE_ANONYMAT", mode: "PDF", libelle: `${kind === "etiquettes" ? "Codes à coller" : "Liste des codes"} · ${table.matiere} · ${title} · ${table.classe}`, reference: `${table.lignes.length} code(s)` });
    }));
  const prepareCodes = async () => {
    if (!(await askConfirm({ title: "Corriger sans voir les noms ?", message: "Chaque étudiant reçoit un code à coller sur sa copie. Pendant la correction, on voit seulement les codes. Les noms reviennent quand les notes sont validées.", confirmLabel: "Préparer et imprimer les codes" }))) return;
    void action.run(async () => { apply(await send<Grid>(`/notes/evaluations/${evaluationId}/anonymat`, "POST", undefined, true)); await printCodes("etiquettes"); });
  };
  const printSignatures = () =>
    action.run(() => printTask("Préparation de la feuille de présence…", () => rosterPdf({
      title: "FEUILLE DE PRÉSENCE",
      subtitle: `${data.cours.matiere.nom} · ${data.cours.classeNom}`,
      infos: [`${title} (${WORK_NAMES[work.type]}) · ${whenOf(work)}`, `Année ${data.cours.annee} · ${students.length} étudiants attendus`, "Surveillance : ______________________________________   Salle : ______________"],
      columns: [{ label: "N°", width: 10, align: "center" }, { label: "Matricule", width: 28 }, { label: "Nom et prénom", width: 72 }, { label: work.anonyme || data.anonymatObligatoire ? "Code remis" : "Présent", width: 22, align: "center" }, { label: "Signature", width: 48 }],
      rows: students.map((student, index) => [index + 1, student.personne.matricule, personName(student.personne), "", ""]),
      rowHeight: 9.5,
      note: "Chaque étudiant présent signe en face de son nom.",
      fileName: fileName("feuille-de-presence"),
    })));

  // Un seul bouton à la fois : enregistrer, puis valider quand tout est là.
  const retake = work.type === "RATTRAPAGE";
  const validating = !changed && complete && canValidate;
  const status = changed ? "Pas encore enregistré" : !done ? "" : complete && !canValidate ? "C'est enregistré. L'administration de l'école va les valider." : "C'est enregistré";
  const canPrepare = open && !work.anonyme && Boolean(data.gereAnonymat) && !work.notesSaisies && !data.verrouille;
  const keeper = Boolean(work.anonyme) && Boolean(data.gereAnonymat);
  const more: MenuAction[] = [
    ...(open && students.length ? [{ label: "Imprimer la feuille de présence", hint: "À faire signer le jour de l'épreuve", icon: ListChecks, onClick: () => void printSignatures() }] : []),
    ...(editable ? [{ label: "Changer le titre ou la date", hint: "L'heure et la salle aussi", icon: CalendarClock, onClick: () => setModal("details") }] : []),
    ...(canPrepare && !needsCodes ? [{ label: "Corriger sans voir les noms", hint: "Un code remplace le nom sur chaque copie", icon: EyeOff, onClick: () => void prepareCodes() }] : []),
    ...(keeper && open ? [
      { label: "Imprimer les codes à coller", hint: "Un par copie", icon: Printer, onClick: () => void printCodes("etiquettes") },
      { label: "Noter les absents", hint: "D'après la feuille de présence", icon: UserX, onClick: () => setModal("absents") },
    ] : []),
    ...(keeper ? [{ label: "Imprimer la liste des codes", hint: "Quel code est à quel étudiant", icon: KeyRound, onClick: () => void printCodes("liste") }] : []),
    ...(editable ? [{ label: "Supprimer", hint: done ? "Les notes seront perdues" : undefined, icon: Trash2, danger: true, onClick: () => void remove() }] : []),
  ];

  const move = (event: KeyboardEvent<HTMLInputElement>, step: number) => {
    event.preventDefault();
    const fields = [...(list.current?.querySelectorAll<HTMLInputElement>("input.grade-box") ?? [])];
    const next = fields[fields.indexOf(event.currentTarget) + step];
    if (next) { next.focus(); next.select(); }
    else if (step > 0) document.getElementById("save-notes")?.focus();
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") move(event, 1);
    else if (event.key === "ArrowUp") move(event, -1);
    else if (event.key === "Enter" && find.trim()) {
      // Pile de copies en désordre : la note mise, on cherche tout de suite la suivante.
      event.preventDefault();
      setFind("");
      document.querySelector<HTMLInputElement>(".sheet .search-box input")?.focus();
    } else if (event.key === "Enter") move(event, 1);
  };

  return (
    <div className="content-scroll sheet narrow">
      <BackButton to={subjectPath} label={data.cours.matiere.nom} />
      <header className="sheet-head">
        <div className="sheet-who">
          <h1>{title}</h1>
          <p>{work.type === "CONTROLE" ? "" : `${WORK_NAMES[work.type]} · `}{data.cours.classeNom} · {whenOf(work)} · noté sur {max}</p>
        </div>
        <div className="sheet-actions"><ActionMenu label="Autres actions" actions={more} /></div>
      </header>

      {data.verrouille
        ? <p className="notice"><span>Le semestre est terminé : ces notes ne changent plus.</span></p>
        : !open
          ? <p className="notice"><span>Notes validées{work.valideParNom ? ` par ${work.valideParNom}` : ""}. {data.peutValider ? "" : "Une erreur ? L'administration de l'école peut les rouvrir."}</span>{data.peutValider && <button type="button" className="link-button" onClick={() => void reopen()}><LockOpen size={17} aria-hidden="true" /> Rouvrir pour corriger</button>}</p>
          : needsCodes && (
            <p className="notice warn">
              <span>{data.gereAnonymat ? "Ici, on corrige sans voir les noms. Il faut d'abord un code à coller sur chaque copie." : "Ici, on corrige sans voir les noms. L'administration de l'école doit d'abord préparer un code pour chaque copie ; vous mettrez ensuite les notes sur cette page."}</span>
              {canPrepare && <button type="button" className="primary-button compact" disabled={action.busy} onClick={() => void prepareCodes()}>Préparer et imprimer les codes</button>}
            </p>
          )}

      {!needsCodes && (
        <>
          {retake && editable && <p className="quiet-note">Mettez une note seulement à ceux qui ont passé le rattrapage.</p>}
          {(coded || (editable && lines.length > 12)) && (
            <div className="list-tools">
              <SearchBox value={find} onChange={setFind} onEnter={() => shown[0] && focusOn(shown[0].key)} placeholder={coded ? "Taper le code de la copie" : "Chercher un nom"} near={named.near} />
              {coded && editable && <button type="button" className="secondary-button" onClick={() => setModal("camera")}><Camera size={18} aria-hidden="true" /> Lire avec la caméra</button>}
            </div>
          )}
          {copies.error && <p className="notice warn">{copies.error}</p>}
          {coded && !copies.data ? !copies.error && <LoadingBlock lines={8} /> : !lines.length ? (
            <div className="list-empty"><p>Il n&apos;y a pas encore d&apos;étudiant dans cette classe.</p></div>
          ) : (
            <ul className="grade-lines" ref={list}>
              {shown.map((line) => {
                const entry = entryOf(line);
                const problem = noteProblem(entry.valeur, max);
                return (
                  <li key={line.key}>
                    <label className="grade-who" htmlFor={fieldId(line.key)}><strong>{line.name}</strong>{problem && <small className="tone-bad" role="alert">{problem}</small>}</label>
                    {editable ? (
                      <>
                        <input id={fieldId(line.key)} className="grade-box" type="text" inputMode="decimal" autoComplete="off" placeholder={entry.absent ? "—" : `/ ${max}`} aria-label={`Note de ${line.name}`} aria-invalid={Boolean(problem)} value={entry.valeur} onKeyDown={onKey}
                          onChange={(event) => change(line, /^\s*a/i.test(event.target.value) ? { valeur: "", absent: true } : { valeur: event.target.value, absent: false })} />
                        <button type="button" className="grade-absent" aria-pressed={entry.absent} aria-label={`${line.name} : ${coded ? "pas de copie" : "absent"}`} onClick={() => change(line, { valeur: "", absent: !entry.absent })}>{coded ? "Pas de copie" : "Absent"}</button>
                      </>
                    ) : <b className={entry.absent ? "tone-bad" : undefined}>{entry.absent ? (coded ? "Pas de copie" : "Absent") : entry.valeur || "—"}</b>}
                  </li>
                );
              })}
              {!shown.length && <li><span className="grade-who">{coded ? "Aucune copie n'a ce code." : "Aucun nom ne correspond."}</span></li>}
              {!find.trim() && !coded && exempt.map((student) => <li key={student.inscriptionId} data-off><span className="grade-who"><strong>{personName(student.personne)}</strong></span><span>Matière déjà acquise</span></li>)}
            </ul>
          )}
          {action.error && <p className="notice warn grade-problem" role="alert">{action.error}</p>}
          {open && lines.length > 0 && (editable || canValidate) && (
            <div className="save-bar" role="region" aria-label="Enregistrer">
              <p><strong>{done} {done > 1 ? "notes" : "note"}{retake ? "" : ` sur ${lines.length}`}</strong>{status && <span>{status}</span>}</p>
              {validating
                ? <button type="button" id="save-notes" className="primary-button compact" disabled={action.busy} onClick={() => void validate()}>Valider les notes</button>
                : editable && (changed > 0 || !complete) && <button type="button" id="save-notes" className="primary-button compact" disabled={action.busy || !changed} onClick={() => void save()}>{action.busy ? "Enregistrement…" : "Enregistrer les notes"}</button>}
            </div>
          )}
        </>
      )}

      {modal === "details" && <WorkDetailsModal work={work} title={work.libelle} about={`${data.cours.matiere.nom} · ${data.cours.classeNom}`} onClose={() => setModal(null)} onSaved={grid.reload} />}
      {modal === "absents" && <ExamAbsents evaluationId={evaluationId} onClose={() => setModal(null)} onSaved={() => { setDraft({}); copies.reload(); grid.reload(); }} />}
      {modal === "camera" && <CameraScanner title="Lire le code d'une copie" hint="Montrez le code collé sur la copie : la case de sa note s'ouvre toute seule." extract={(raw) => raw.trim().toUpperCase().match(/IPAIM-\d{3}[A-Z]/)?.[0] ?? null} onClose={() => setModal(null)} onCode={(code) => {
        setModal(null);
        if (!lines.some((line) => line.key === code)) return toast(`Le code ${code} n'est pas dans cette liste.`, "error");
        setFind(code);
        requestAnimationFrame(() => focusOn(code));
      }} />}
    </div>
  );
}

/** Copies sans nom : l'administration note par leur nom ceux qui n'ont pas composé. */
function ExamAbsents({ evaluationId, onClose, onSaved }: { evaluationId: string; onClose: () => void; onSaved: () => void }) {
  type Call = { etudiants: Array<{ inscriptionId: string; nom: string; prenom: string; absent: boolean }> };
  const call = useLoad<Call>(`/notes/evaluations/${evaluationId}/absents`);
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const action = useAction();
  const people = call.data?.etudiants ?? [];
  const absent = chosen ?? new Set(people.filter((person) => person.absent).map((person) => person.inscriptionId));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send(`/notes/evaluations/${evaluationId}/absents`, "PUT", { inscriptionIds: [...absent] }, true);
      toast(absent.size ? `${absent.size} ${absent.size > 1 ? "absents enregistrés" : "absent enregistré"}.` : "Tout le monde est présent.");
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title="Qui était absent ?" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <p className="quiet-note">Touchez les absents. Pendant la correction, on verra seulement « Pas de copie » en face de leur code.</p>
        {call.error ? <p className="notice warn">{call.error}</p> : !call.data ? <LoadingBlock lines={6} /> : <AbsentPicker groups={[{ key: "tous", people: people.map((person) => ({ id: person.inscriptionId, name: personName(person) })) }]} absent={absent} onChange={setChosen} />}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!call.data} label={absent.size ? `Enregistrer ${absent.size} ${absent.size > 1 ? "absents" : "absent"}` : "Personne n'était absent"} onCancel={onClose} />
      </form>
    </Modal>
  );
}
