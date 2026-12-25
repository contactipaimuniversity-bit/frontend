"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronRight, ListChecks, ScanLine, Search } from "lucide-react";
import { CardScanner, Flash } from "@/components/enseignant/card-scanner";
import { Avatar, EmptyState, Skeleton, closeSheet } from "@/components/etudiant/student-ui";
import { searchIn } from "@/lib/search-match";
import { Draft, Mark, NoInternet, RollCall, RollStudent, TeacherCourse, TeacherDay, cardFingerprint, keepDraft, readDraft, teacherFetch, teacherPhoto } from "@/lib/teacher-api";
import { classesOf, goBack, goTo, some, toMinutes, useSchoolTime } from "@/lib/teacher-space";
import { hourText } from "@/lib/words";

// L'appel, une question à la fois : comment le faire, qui est là, ce qui a été
// fait. Rien n'est perdu tant qu'il n'est pas envoyé.

const nameOf = (student: RollStudent) => `${student.nom.toUpperCase()} ${student.prenom}`;
const dayOf = (date: string) => new Date(`${date.slice(0, 10)}T12:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const MANY = 15;

export function RollScreen({ course, date, day, step, onSent }: { course: TeacherCourse; date: string; day: TeacherDay; step: string | null; onSent: () => void }) {
  const today = date === day.date;
  const here = `?cours=${course.creneauId}${today ? "" : `&jour=${date}`}`;
  const path = `/enseignant/cours/${course.creneauId}/liste${today ? "" : `?date=${date}`}`;
  const time = useSchoolTime(day);
  const start = toMinutes(course.heureDebut);
  const started = !today || time >= start;
  // Minutes de retard de qui arrive maintenant ; après la fin du cours, on ne devine plus.
  const delay = today && time < toMinutes(course.heureFin) ? Math.max(0, time - start) : 0;

  const [roll, setRoll] = useState<RollCall | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft>(() => readDraft(date, course.creneauId));
  const [correction, setCorrection] = useState<Draft | null>(null);
  const [scanning, setScanning] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [sending, setSending] = useState(false);
  const photos = usePhotos(roll);

  const load = useCallback(async () => {
    setError("");
    try {
      setRoll(await teacherFetch<RollCall>(path));
    } catch (failure) {
      setError(messageOf(failure));
    }
  }, [path]);
  useEffect(() => { queueMicrotask(() => void load()); }, [load]);

  // L'appel en cours survit à une fermeture de l'application.
  useEffect(() => {
    if (draft.mode) keepDraft(date, course.creneauId, { ...draft, cours: course });
  }, [draft, date, course]);

  const students = useMemo(() => roll?.etudiants ?? [], [roll]);
  const cards = students.filter((student) => student.cartes.length).length;
  const sent = roll?.envoye ?? null;
  const correcting = Boolean(sent && correction && step);
  const work = correcting ? correction! : draft;
  // Sans carte dans la classe, ou pour un jour passé, il n'y a qu'une façon de faire.
  const mode = work.mode ?? (today && cards ? null : "noms");
  const change = useCallback((next: (current: Draft) => Draft) => {
    if (correcting) setCorrection((current) => current && next(current));
    else setDraft((current) => next({ ...current, mode: current.mode ?? "noms" }));
  }, [correcting]);
  const markOf = (student: RollStudent): Mark | null => work.marks[student.inscriptionId] ?? (mode === "noms" ? { etat: "P" } : null);
  const mark = (student: RollStudent, value: Mark) => change((current) => ({ ...current, marks: { ...current.marks, [student.inscriptionId]: value } }));
  const arrival: Mark = delay > day.toleranceRetard ? { etat: "R", minutes: Math.min(240, delay) } : { etat: "P" };

  // Toucher un nom : pas encore là → là ; là → absent ; absent ou en retard → là.
  const touch = (student: RollStudent) => {
    const now = markOf(student);
    mark(student, !now ? arrival : { etat: now.etat === "P" ? "A" : "P" });
  };

  const byCard = useMemo(() => new Map(students.flatMap((student) => student.cartes.map((card) => [card, student] as const))), [students]);
  const onCode = async (code: string) => {
    const student = byCard.get(await cardFingerprint(code));
    if (!student) {
      setFlash({ tone: "bad", text: "Cette carte n'est pas de cette classe, ou elle n'est plus valable.", at: Date.now() });
      navigator.vibrate?.([60, 60, 60]);
      return;
    }
    navigator.vibrate?.(80);
    const known = work.marks[student.inscriptionId];
    if (known && known.etat !== "A") return setFlash({ tone: "ok", text: `${nameOf(student)} : déjà noté`, at: Date.now() });
    mark(student, arrival);
    setFlash({ tone: arrival.etat === "R" ? "warn" : "ok", text: `${nameOf(student)}${arrival.etat === "R" ? `, ${arrival.minutes} min de retard` : ""}`, at: Date.now() });
  };

  const present = students.filter((student) => markOf(student)?.etat === "P");
  const late = students.filter((student) => markOf(student)?.etat === "R");
  const absent = students.filter((student) => (markOf(student)?.etat ?? "A") === "A");

  const send = async () => {
    setSending(true);
    setError("");
    const contenu = work.contenu.trim();
    const retards = late.map((student) => ({ inscriptionId: student.inscriptionId, minutes: markOf(student)?.minutes || 1 }));
    try {
      await teacherFetch("/enseignant/appel", { method: "POST", body: { creneauId: course.creneauId, date, contenu, presents: present.map((student) => student.inscriptionId), retards, ...(correcting ? { correction: true } : {}) } });
      keepDraft(date, course.creneauId, null);
      setRoll((current) => current && { ...current, envoye: { contenu, absents: absent.map((student) => student.inscriptionId), retards } });
      setDraft({ mode: null, marks: {}, contenu: "" });
      setCorrection(null);
      onSent();
      goBack(here, correcting ? 2 : 1);
    } catch (failure) {
      setError(failure instanceof NoInternet ? "Il n'y a pas internet. L'appel reste gardé sur ce téléphone : touchez de nouveau le bouton quand internet revient." : messageOf(failure));
    } finally {
      setSending(false);
    }
  };

  const correct = () => {
    if (!sent) return;
    const marks = Object.fromEntries<Mark>([...sent.absents.map((id) => [id, { etat: "A" }] as const), ...sent.retards.map((item) => [item.inscriptionId, { etat: "R", minutes: item.minutes }] as const)]);
    setCorrection({ mode: "noms", marks, contenu: sent.contenu });
    goTo(`${here}&etape=corriger`);
  };

  const last = step === "fin" && mode !== null && (!sent || correcting);
  const choose = (next: "cartes" | "noms") => {
    change((current) => ({ ...current, mode: next }));
    setScanning(next === "cartes");
  };
  return (
    <main className="stu-main stu-main-card">
      <div className="stu-screen tch-roll">
        <header className="stu-screen-head">
          <button type="button" className="stu-icon-button" aria-label="Retour" onClick={() => goBack(last && !correcting ? here : "")}><ArrowLeft size={20} aria-hidden="true" /></button>
          <div className="stu-screen-title">
            <h1>{course.matiere}</h1>
            <p>{classesOf(course)}, {today ? `${course.heureDebut} à ${course.heureFin}` : dayOf(date)}</p>
          </div>
        </header>
        {!roll ? (
          error ? <div className="stu-error"><p>{error}</p><button type="button" className="stu-button stu-button-ghost" onClick={() => void load()}>Réessayer</button></div> : <Skeleton lines={6} />
        ) : sent && !correcting ? (
          <SentRoll sent={sent} students={students} onCorrect={correct} />
        ) : last ? (
          <LastStep
            absent={absent} late={late.map((student) => ({ student, minutes: markOf(student)?.minutes || 1 }))}
            before={roll.precedent} content={work.contenu} onContent={(contenu) => change((current) => ({ ...current, contenu }))}
            waitFor={started ? null : hourText(`${date}T${course.heureDebut}`)} paid={Boolean(course.presenceAttendue) && !correcting} error={error} busy={sending} label={correcting ? "Enregistrer la correction" : "Envoyer l'appel"} onSend={() => void send()}
          />
        ) : mode === null ? (
          <Ways cards={cards} total={students.length} onChoose={choose} />
        ) : (
          <>
            {!students.length ? <EmptyState title="Pas encore d'étudiant dans cette classe" text="Notez seulement ce que vous avez fait." /> : mode === "cartes" ? (
              <div className="tch-scan">
                <button type="button" className="stu-button stu-button-primary stu-button-block" onClick={() => setScanning(true)}><ScanLine aria-hidden="true" /> Scanner les cartes</button>
                <p>Quelqu&apos;un n&apos;a pas sa carte ? Touchez son nom.</p>
              </div>
            ) : (
              <p className="tch-guide">Touchez ceux qui ne sont pas là.</p>
            )}
            {students.length > 0 && <StudentList students={students} photos={photos} shared={course.classe.includes(" · ")} cards={mode === "cartes"} markOf={markOf} onTouch={touch} onLate={(student) => mark(student, { etat: "R", minutes: Math.min(240, delay) || day.toleranceRetard })} onMinutes={(student, minutes) => mark(student, { etat: "R", minutes })} />}
            {students.length > 0 && !correcting && (mode === "cartes" ? <button type="button" className="stu-more" onClick={() => choose("noms")}>Tous les autres sont là</button> : today && cards > 0 && <button type="button" className="stu-more" onClick={() => choose("cartes")}>Scanner les cartes à la place</button>)}
            <div className="tch-bar">
              <p>{!students.length ? "" : mode === "cartes" && absent.length === students.length ? "Personne n'est encore noté" : [absent.length ? some(absent.length, "absent", "absents") : "Tout le monde est là", late.length ? `${late.length} en retard` : ""].filter(Boolean).join(", ")}</p>
              <button type="button" className="stu-button stu-button-primary" disabled={mode === "cartes" && students.length > 0 && absent.length === students.length} onClick={() => goTo(`${here}&etape=fin`)}>Continuer</button>
            </div>
          </>
        )}
      </div>
      {scanning && <CardScanner flash={flash} onFlashEnd={() => setFlash(null)} count={present.length + late.length} total={students.length} onCode={(code) => void onCode(code)} onByName={() => { change((current) => ({ ...current, mode: "noms" })); closeSheet(); }} onClose={() => setScanning(false)} />}
    </main>
  );
}

const messageOf = (failure: unknown) => (failure instanceof Error ? failure.message : "Ça n'a pas marché. Réessayez dans un instant.");

/** Les photos arrivent une à une, pour comparer le visage à celui de la carte. */
function usePhotos(roll: RollCall | null) {
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const people = roll?.etudiants;
  useEffect(() => {
    if (!people) return;
    let active = true;
    const urls: string[] = [];
    void (async () => {
      for (const student of people.filter((item) => item.photo)) {
        const url = await teacherPhoto(student.personneId);
        if (url) urls.push(url);
        if (!active) break;
        if (url) setPhotos((current) => ({ ...current, [student.personneId]: url }));
      }
      if (!active) urls.forEach((url) => URL.revokeObjectURL(url));
    })();
    return () => { active = false; urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [people]);
  return photos;
}

// ---------- Comment faire l'appel ----------

function Ways({ cards, total, onChoose }: { cards: number; total: number; onChoose: (mode: "cartes" | "noms") => void }) {
  return (
    <section className="stu-section">
      <div className="stu-section-head"><h2>Comment faire l&apos;appel ?</h2></div>
      <div className="tch-ways">
        <button type="button" onClick={() => onChoose("noms")}>
          <ListChecks aria-hidden="true" />
          <span><strong>Dire les noms</strong><small>Tout le monde est noté présent. Vous touchez seulement les absents.</small></span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onChoose("cartes")}>
          <ScanLine aria-hidden="true" />
          <span><strong>Scanner les cartes</strong><small>Chaque étudiant montre sa carte au téléphone. {cards < total ? `${some(cards, "étudiant a", "étudiants ont")} une carte, sur ${total}.` : "Tous ont une carte."}</small></span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

// ---------- Qui est là ----------

function StudentList({ students, photos, shared, cards, markOf, onTouch, onLate, onMinutes }: {
  students: RollStudent[]; photos: Record<string, string>; shared: boolean; cards: boolean;
  markOf: (student: RollStudent) => Mark | null; onTouch: (student: RollStudent) => void; onLate: (student: RollStudent) => void; onMinutes: (student: RollStudent, minutes: number) => void;
}) {
  const [query, setQuery] = useState("");
  const names = students.map(nameOf);
  const shown = searchIn(students, query, (student) => [`${student.nom} ${student.prenom}`, student.matricule]).rows;
  return (
    <>
      {students.length > MANY && (
        <label className="tch-search"><Search size={18} aria-hidden="true" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Chercher un nom" aria-label="Chercher un nom" autoComplete="off" /></label>
      )}
      {!shown.length && <EmptyState title="Aucun nom ne ressemble à cela" />}
      <ul className="tch-list">
        {shown.map((student) => {
          const mark = markOf(student);
          const twin = names.filter((name) => name === nameOf(student)).length > 1;
          const detail = [shared ? student.classe : "", twin ? student.matricule : "", cards && !mark && !student.cartes.length ? "sans carte" : ""].filter(Boolean).join(", ");
          const state = !mark ? "Pas encore là" : mark.etat === "P" ? "Présent" : mark.etat === "R" ? "En retard" : "Absent";
          return (
            <li key={student.inscriptionId} className={!mark ? "" : mark.etat === "P" ? "ok" : mark.etat === "R" ? "warn" : "bad"}>
              <button type="button" className="tch-student" onClick={() => onTouch(student)}>
                <Avatar photo={photos[student.personneId] ?? null} name={`${student.prenom} ${student.nom}`} size={42} />
                <span><strong>{nameOf(student)}</strong>{detail && <small>{detail}</small>}</span>
                <em>{state}</em>
              </button>
              {mark?.etat === "A" && <button type="button" className="tch-late" onClick={() => onLate(student)}>Plutôt en retard ?</button>}
              {mark?.etat === "R" && <Minutes value={mark.minutes ?? 1} onChange={(minutes) => onMinutes(student, minutes)} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Les minutes de retard, corrigées sur place. Le champ peut rester vide le temps d'écrire. */
function Minutes({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const [text, setText] = useState(String(value));
  return (
    <label className="tch-minutes">
      <input type="text" inputMode="numeric" value={text} maxLength={3} onChange={(event) => { const digits = event.target.value.replace(/\D/g, ""); setText(digits); if (Number(digits)) onChange(Math.min(240, Number(digits))); }} onBlur={() => setText(String(value))} />
      <span>minutes de retard</span>
    </label>
  );
}

// ---------- Ce qui a été fait, puis l'envoi ----------

const NAMES_SHOWN = 8;
function Names({ people }: { people: string[] }) {
  const [all, setAll] = useState(false);
  const hidden = people.length - NAMES_SHOWN;
  if (hidden < 2 || all) return <dd>{people.join(", ")}</dd>;
  return <dd>{people.slice(0, NAMES_SHOWN).join(", ")} <button type="button" onClick={() => setAll(true)}>et {hidden} autres</button></dd>;
}

function Summary({ absent, late }: { absent: string[]; late: string[] }) {
  if (!absent.length && !late.length) return <p className="tch-done"><Check aria-hidden="true" /> Tout le monde est là.</p>;
  return (
    <dl className="tch-summary">
      {absent.length > 0 && <div className="bad"><dt>{some(absent.length, "absent", "absents")}</dt><Names people={absent} /></div>}
      {late.length > 0 && <div className="warn"><dt>{late.length} en retard</dt><Names people={late} /></div>}
    </dl>
  );
}

function LastStep({ absent, late, before, content, onContent, waitFor, paid, error, busy, label, onSend }: {
  absent: RollStudent[]; late: Array<{ student: RollStudent; minutes: number }>; before: RollCall["precedent"]; content: string; onContent: (value: string) => void;
  waitFor: string | null; paid: boolean; error: string; busy: boolean; label: string; onSend: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [missing, setMissing] = useState(false);
  const submit = () => {
    if (content.trim().length < 5) {
      setMissing(true);
      field.current?.focus();
      return;
    }
    onSend();
  };
  return (
    <>
      <Summary absent={absent.map(nameOf)} late={late.map(({ student, minutes }) => `${nameOf(student)} (${minutes} min)`)} />
      <section className="tch-content">
        <label className="stu-field">
          <span>Qu&apos;avez-vous fait pendant ce cours ?</span>
          <textarea ref={field} rows={4} value={content} onChange={(event) => { onContent(event.target.value); setMissing(false); }} maxLength={2000} placeholder="Exemple : chapitre 3, exercices 1 à 4" />
        </label>
        {before && <p><strong>La dernière fois, {dayOf(before.date)} :</strong> {before.contenu}</p>}
      </section>
      {paid && !error && !waitFor && <p className="tch-warning">La paie de ce mois est déjà faite : l&apos;administration doit d&apos;abord noter que vous êtes venu. En attendant, l&apos;appel reste gardé sur ce téléphone.</p>}
      {missing && <p className="stu-form-error" role="alert">Écrivez en quelques mots ce que vous avez fait.</p>}
      {error && <p className="stu-form-error" role="alert">{error}</p>}
      {waitFor && <p className="tch-warning">Le cours commence à {waitFor}. Vous pourrez envoyer l&apos;appel à ce moment-là : il reste gardé sur ce téléphone.</p>}
      <button type="button" className="stu-button stu-button-primary stu-button-block" disabled={busy || Boolean(waitFor)} onClick={submit}>{busy ? "Un instant…" : label}</button>
    </>
  );
}

// ---------- Appel envoyé ----------

function SentRoll({ sent, students, onCorrect }: { sent: NonNullable<RollCall["envoye"]>; students: RollStudent[]; onCorrect: () => void }) {
  const absent = students.filter((student) => sent.absents.includes(student.inscriptionId)).map(nameOf);
  const late = sent.retards.flatMap((item) => students.filter((student) => student.inscriptionId === item.inscriptionId).map((student) => `${nameOf(student)} (${item.minutes} min)`));
  return (
    <>
      <p className="tch-done"><Check aria-hidden="true" /> Appel envoyé à l&apos;école.</p>
      {(absent.length > 0 || late.length > 0) && <Summary absent={absent} late={late} />}
      <section className="tch-content"><p><strong>{absent.length || late.length ? "" : "Tout le monde était là. "}Ce que vous avez fait :</strong> {sent.contenu}</p></section>
      <button type="button" className="stu-button stu-button-ghost" onClick={onCorrect}>Corriger</button>
    </>
  );
}
