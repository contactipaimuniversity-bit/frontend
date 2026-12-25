"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, ChevronRight, Clock, Download, LogOut, MapPin, Users } from "lucide-react";
import { RollScreen } from "@/components/enseignant/teacher-roll";
import { useInstallHelp } from "@/components/etudiant/student-setup";
import { EmptyState, PasswordField, Pill, Section, Sheet, Skeleton, closeSheet } from "@/components/etudiant/student-ui";
import { hasAccess } from "@/lib/access";
import { NotATeacher, TeacherCourse, TeacherDay, WaitingRoll, leaveTeacherSpace, openTeacherSession, readDraft, shareSession, teacherAccount, teacherFetch, useTeacherToken, waitingRolls } from "@/lib/teacher-api";
import { classesOf, goTo, phoneMinutes, some, toMinutes, usePlace, useSchoolTime } from "@/lib/teacher-space";
import { User } from "@/lib/types";
import { hourText } from "@/lib/words";

// L'espace du professeur sur son téléphone : ses cours du jour, et l'appel.

const SPACE = { path: "/enseignant", name: "IPAIM Professeur", formal: true };

export function TeacherApp() {
  const token = useTeacherToken();
  return <div className="stu-root">{token === undefined ? null : token ? <TeacherSpace /> : <TeacherLogin />}</div>;
}

// ---------- Entrer ----------

function TeacherLogin() {
  // Session finie : son adresse est déjà écrite, il ne reste que le mot de passe.
  const [known] = useState(teacherAccount);
  const [email, setEmail] = useState(known?.email ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const install = useInstallHelp(SPACE);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await teacherFetch<{ access_token: string; utilisateur: User }>("/auth/login", { method: "POST", body: { email: email.trim(), motDePasse: password }, auth: false });
      openTeacherSession(result.access_token, result.utilisateur);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Ça n'a pas marché. Réessayez dans un instant.");
      setBusy(false);
    }
  };
  return (
    <main className="stu-login">
      <div className="stu-login-top">
        <Image src="/etudiant/icon-192.png" alt="IPAIM University" width={56} height={56} priority unoptimized />
      </div>
      <div className="stu-login-body">
        <h1>Espace <em>professeur</em></h1>
        {known && <p className="stu-lead">Entrez de nouveau votre mot de passe pour continuer.</p>}
        <form className="stu-form" onSubmit={(event) => void submit(event)}>
          <div className="stu-box">
            <label className="stu-field">
              <span>Votre adresse email</span>
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required />
            </label>
            <PasswordField label="Votre mot de passe" value={password} onChange={setPassword} autoComplete="current-password" />
          </div>
          {error && <p className="stu-form-error" role="alert">{error}</p>}
          <div className="stu-form-actions">
            <button type="submit" className="stu-button stu-button-primary" disabled={busy}>{busy ? "Un instant…" : "Entrer"}</button>
          </div>
        </form>
        <p className="stu-login-help">Pas de compte, ou mot de passe oublié ? Demandez-le à l&apos;administration de l&apos;école.</p>
      </div>
      {install.available && <button type="button" className="stu-link stu-login-install" onClick={install.start}>Installer l&apos;application sur ce téléphone</button>}
      {install.sheet}
      <p className="stu-login-foot">IPAIM University, par PEJOSOFT CORPORATION</p>
    </main>
  );
}

// ---------- Les cours du jour ----------

function TeacherSpace() {
  const place = usePlace();
  const [day, setDay] = useState<TeacherDay | null>(null);
  const [kept, setKept] = useState<WaitingRoll[]>([]);
  const [error, setError] = useState("");
  const [stranger, setStranger] = useState(false);
  const load = useCallback(async () => {
    try {
      const data = await teacherFetch<TeacherDay>("/enseignant/cours-du-jour");
      setDay({ ...data, date: data.date.slice(0, 10), shift: toMinutes(data.heure) - phoneMinutes() });
      // Un appel qui vient de partir reste ouvert sur son écran.
      const found = waitingRolls(data.date.slice(0, 10));
      setKept((before) => [...found, ...before.filter((item) => !found.some((other) => other.date === item.date && other.course.creneauId === item.course.creneauId))]);
      setError("");
    } catch (failure) {
      setStranger(failure instanceof NotATeacher);
      setError(failure instanceof Error ? failure.message : "Ça n'a pas marché. Réessayez dans un instant.");
    }
  }, []);
  // Les cours se relisent tout seuls quand on revient sur l'application.
  useEffect(() => {
    queueMicrotask(() => void load());
    const onReturn = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [load]);

  const waiting = kept.filter((item) => readDraft(item.date, item.course.creneauId).mode);
  const late = place.date ? kept.find((item) => item.date === place.date && item.course.creneauId === place.course) : undefined;
  const course = late?.course ?? (place.date ? undefined : day?.cours.find((item) => item.creneaux.includes(place.course ?? "")));
  if (day && course) return <RollScreen key={`${course.creneauId}@${late?.date ?? day.date}`} course={course} date={late?.date ?? day.date} day={day} step={place.step} onSent={() => void load()} />;
  return (
    <main className="stu-main stu-main-card">
      <div className="stu-screen">
        <DayHeader day={day} waiting={waiting} />
        {error && (
          <div className="stu-error">
            <p>{error}</p>
            {stranger ? <button type="button" className="stu-button stu-button-ghost" onClick={leaveTeacherSpace}>Entrer avec un autre compte</button> : <button type="button" className="stu-button stu-button-ghost" onClick={() => void load()}>Réessayer</button>}
          </div>
        )}
        {day ? <DayCourses day={day} waiting={waiting} missing={Boolean(place.course)} /> : !error && <Skeleton lines={4} />}
        {!stranger && <Links />}
      </div>
    </main>
  );
}

function DayHeader({ day, waiting }: { day: TeacherDay | null; waiting: WaitingRoll[] }) {
  const [leaving, setLeaving] = useState(false);
  const unsent = waiting.length > 0 || Boolean(day?.cours.some((course) => !course.appelFait && readDraft(day.date, course.creneauId).mode));
  return (
    <header className="stu-home-head">
      <div className="stu-greeting">
        <p>{day ? new Date(`${day.date}T12:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "\u00a0"}</p>
        <h1>Bonjour{day ? <>, <span>{day.enseignant.prenom.split(" ")[0]}</span></> : ""}</h1>
      </div>
      <button type="button" className="stu-icon-button tch-leave" onClick={() => setLeaving(true)} aria-label="Se déconnecter"><LogOut size={20} aria-hidden="true" /></button>
      {leaving && (
        <Sheet title="Se déconnecter ?" onClose={() => setLeaving(false)}>
          <div className="stu-steps">
            <p>Pour revenir, il vous faudra votre adresse email et votre mot de passe.</p>
            {unsent && <p className="tch-warning">Vous avez un appel pas encore envoyé : il sera perdu.</p>}
            <button type="button" className="stu-button stu-button-primary stu-button-block" onClick={closeSheet}>Rester</button>
            <button type="button" className="stu-button stu-button-danger" onClick={() => { closeSheet(); leaveTeacherSpace(); }}>Se déconnecter</button>
          </div>
        </Sheet>
      )}
    </header>
  );
}

function DayCourses({ day, waiting, missing }: { day: TeacherDay; waiting: WaitingRoll[]; missing: boolean }) {
  const time = useSchoolTime(day);
  const started = (course: TeacherCourse) => time >= toMinutes(course.heureDebut);
  const live = (course: TeacherCourse) => started(course) && time < toMinutes(course.heureFin);
  const begun = (course: TeacherCourse) => !course.appelFait && Boolean(readDraft(day.date, course.creneauId).mode);
  const open = day.cours.filter((course) => !course.appelFait);
  // Un seul cours en grand : celui de maintenant, sinon celui dont l'appel manque, sinon le prochain.
  const main = open.find(live) ?? open.find(started) ?? open[0];
  const others = day.cours.filter((course) => course !== main);
  return (
    <>
      {missing && <p className="tch-warning">Ce cours n&apos;est pas dans vos cours d&apos;aujourd&apos;hui.</p>}
      {waiting.length > 0 && (
        <Section title="Appels pas encore envoyés">
          <div className="tch-courses">
            {waiting.map(({ date, course }) => (
              <CourseRow key={`${date}:${course.creneauId}`} course={course} detail={new Date(`${date}T12:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} mark={<Pill tone="warn">À envoyer</Pill>} onOpen={() => goTo(`?cours=${course.creneauId}&jour=${date}`)} />
            ))}
          </div>
        </Section>
      )}
      {!day.cours.length ? <EmptyState title="Vous n'avez pas de cours aujourd'hui" /> : !main && <p className="tch-done"><Check aria-hidden="true" /> Tous vos appels d&apos;aujourd&apos;hui sont envoyés.</p>}
      {main?.presenceAttendue && started(main) && <p className="tch-warning">La paie de ce mois est déjà faite. Faites l&apos;appel, puis demandez à l&apos;administration de noter que vous êtes venu avant de l&apos;envoyer.</p>}
      {main && (
        <section className="stu-next tch-now" aria-label={main.matiere}>
          <span className="stu-next-when">{live(main) ? "En ce moment" : started(main) ? "Appel à faire" : `À ${hourText(`${day.date}T${main.heureDebut}`)}`}</span>
          <h3>{main.matiere}</h3>
          <p>
            <span><Users size={16} aria-hidden="true" /> {classesOf(main)}</span>
            <span><Clock size={16} aria-hidden="true" /> {main.heureDebut} à {main.heureFin}</span>
            {main.salle && <span><MapPin size={16} aria-hidden="true" /> {main.salle}</span>}
          </p>
          <button type="button" className="stu-button stu-button-block" onClick={() => goTo(`?cours=${main.creneauId}`)}>{begun(main) ? "Continuer l'appel" : "Faire l'appel"}</button>
        </section>
      )}
      {others.length > 0 && (
        <Section title={main ? "Vos autres cours d'aujourd'hui" : "Vos cours d'aujourd'hui"}>
          <div className="tch-courses">
            {others.map((course) => (
              <CourseRow key={course.creneauId} course={course} onOpen={() => goTo(`?cours=${course.creneauId}`)} mark={
                course.appelFait ? <Pill tone="ok">Appel envoyé{course.absents ? `, ${some(course.absents, "absent", "absents")}` : ""}</Pill>
                  : begun(course) ? <Pill tone="warn">Appel pas encore envoyé</Pill>
                    : started(course) ? <Pill tone="warn">Appel à faire</Pill>
                      : <Pill tone="muted">Plus tard</Pill>} />
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

function CourseRow({ course, detail, mark, onOpen }: { course: TeacherCourse; detail?: string; mark: React.ReactNode; onOpen: () => void }) {
  return (
    <button type="button" className="tch-course" onClick={onOpen}>
      <span className="tch-course-time"><b>{course.heureDebut}</b><small>{course.heureFin}</small></span>
      <span className="tch-course-body">
        <strong>{course.matiere}</strong>
        <small>{[classesOf(course), detail ?? course.salle].filter(Boolean).join(", ")}</small>
        {mark}
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}

/** Ce qu'il fait ailleurs, avec le même compte ; et l'application sur son téléphone. */
function Links() {
  const router = useRouter();
  const install = useInstallHelp(SPACE);
  const account = teacherAccount();
  const office = hasAccess(account, "grades") || hasAccess(account, "teaching");
  if (!office && !install.available) return null;
  return (
    <div className="stu-menu">
      {office && <button type="button" onClick={() => { shareSession(); router.push("/"); }}><CalendarDays aria-hidden="true" />Mes notes et ma semaine<ChevronRight aria-hidden="true" /></button>}
      {install.available && <button type="button" onClick={install.start}><Download aria-hidden="true" />Installer l&apos;application<ChevronRight aria-hidden="true" /></button>}
      {install.sheet}
    </div>
  );
}
