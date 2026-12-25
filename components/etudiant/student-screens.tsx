"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { BookOpenCheck, Clock, GraduationCap, IdCard, MapPin, UserRound, UserX, Wallet } from "lucide-react";
import { HomeAnnouncements, MessagesBell } from "@/components/etudiant/student-announcements";
import { SetupCard } from "@/components/etudiant/student-setup";
import { Avatar, EmptyState, Loaded, Pill, ScreenHeader, Section, Skeleton, StaleNote } from "@/components/etudiant/student-ui";
import { Attendance, CardInfo, Exam, Fees, Grades, JOURS, Slot, StudentProfile, StudentResource, Timetable, average, gradeText, hours, money, shortDate, toMinutes, useStudentResource, weekday } from "@/lib/student-api";
import { sortFees } from "@/lib/student-fees";
import type { Training } from "@/lib/trainings";

const EXAM_TYPES: Record<string, string> = { CONTROLE: "Devoir", EXAMEN: "Examen", RATTRAPAGE: "Rattrapage" };

/** Prochain créneau à venir (aujourd'hui, ou le prochain jour de cours). */
function nextSlot(slots: Slot[], now: Date) {
  const today = weekday(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  for (let offset = 0; offset < 7; offset += 1) {
    const day = ((today - 1 + offset) % 7) + 1;
    const [slot] = slots
      .filter((item) => item.jour === day && (offset > 0 || toMinutes(item.heureFin) > minutes))
      .sort((first, second) => toMinutes(first.heureDebut) - toMinutes(second.heureDebut));
    if (slot) return { slot, offset, startsIn: toMinutes(slot.heureDebut) - minutes };
  }
  return null;
}

function whenText({ slot, offset, startsIn }: NonNullable<ReturnType<typeof nextSlot>>) {
  if (offset === 1) return "Demain";
  if (offset > 1) return JOURS[slot.jour];
  if (startsIn <= 0) return "En ce moment";
  return startsIn < 90 ? `Dans ${startsIn} min` : "Aujourd'hui";
}

type SlotStatus = { kind: "past" | "live" | "upcoming"; progress: number; remaining: number };

/** L'heure qui avance : rafraîchie toutes les 30 secondes. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Passé, en cours ou à venir, d'après le jour de la semaine et l'heure. */
function slotStatus(slot: Slot, now: Date): SlotStatus {
  const today = weekday(now);
  const minutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const start = toMinutes(slot.heureDebut);
  const end = toMinutes(slot.heureFin);
  // Le dimanche, la grille affichée est celle de la semaine qui vient.
  if (today === 7) return { kind: "upcoming", progress: 0, remaining: 0 };
  if (slot.jour < today || (slot.jour === today && minutes >= end)) return { kind: "past", progress: 1, remaining: 0 };
  if (slot.jour === today && minutes >= start) return { kind: "live", progress: Math.min(1, (minutes - start) / Math.max(1, end - start)), remaining: Math.ceil(end - minutes) };
  return { kind: "upcoming", progress: 0, remaining: 0 };
}

/** Le cours qui se déroule : une barre qui avance, et dans combien de temps il finit. */
function SlotTrack({ status }: { status: SlotStatus }) {
  if (status.kind !== "live") return null;
  return (
    <div className="stu-slot-track">
      <div className="stu-slot-progress" role="progressbar" aria-valuenow={Math.round(status.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Avancement du cours">
        <span style={{ width: `${status.progress * 100}%` }} />
      </div>
      <small>Fin dans {status.remaining} min</small>
    </div>
  );
}

function SlotPlace({ slot }: { slot: Slot }) {
  if (!slot.salle && !slot.enseignant) return null;
  return (
    <p>
      {slot.salle && <span><MapPin size={14} aria-hidden="true" /> {slot.salle}</span>}
      {slot.enseignant && <span><UserRound size={14} aria-hidden="true" /> {slot.enseignant}</span>}
    </p>
  );
}

function SlotCard({ slot, status }: { slot: Slot; status: SlotStatus }) {
  return (
    <article className={`stu-slot stu-slot-${status.kind}`}>
      <div className="stu-slot-time">
        <strong>{slot.heureDebut}</strong>
        <span>{slot.heureFin}</span>
      </div>
      <div className="stu-slot-body">
        {status.kind === "live" && <Pill tone="ok">En ce moment</Pill>}
        {status.kind === "past" && <Pill tone="muted">Terminé</Pill>}
        <h3>{slot.matiere}</h3>
        <SlotPlace slot={slot} />
        <SlotTrack status={status} />
      </div>
    </article>
  );
}

function ExamCard({ exam }: { exam: Exam }) {
  const date = new Date(exam.date);
  return (
    <article className="stu-exam">
      <div className="stu-exam-date">
        <span>{date.toLocaleDateString("fr-FR", { month: "short" }).replace(".", "")}</span>
        <strong>{date.getDate()}</strong>
      </div>
      <div className="stu-slot-body">
        <Pill tone={exam.type === "EXAMEN" ? "warn" : exam.type === "RATTRAPAGE" ? "bad" : "info"}>{EXAM_TYPES[exam.type] ?? exam.type}</Pill>
        <h3>{exam.matiere}</h3>
        <p>
          <span><Clock size={14} aria-hidden="true" /> {date.toLocaleDateString("fr-FR", { weekday: "long" })}{exam.heureDebut ? `, ${exam.heureDebut}${exam.heureFin ? ` – ${exam.heureFin}` : ""}` : ""}</span>
          {exam.salle && <span><MapPin size={14} aria-hidden="true" /> {exam.salle}</span>}
        </p>
      </div>
    </article>
  );
}

const startOfToday = () => new Date().setHours(0, 0, 0, 0);

// ---------- Accueil ----------

export function HomeScreen({ profile, photo }: { profile: StudentResource<StudentProfile>; photo: string | null }) {
  const now = useNow();
  const student = profile.data?.etudiant;
  return (
    <div className="stu-screen">
      <header className="stu-home-head">
        <div className="stu-greeting">
          <p>{now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1>Bonjour{student ? <>, <span>{student.prenom.split(" ")[0]}</span></> : ""}</h1>
        </div>
        <div className="stu-home-actions">
          <MessagesBell />
          <Link href="/etudiant/profil" className="stu-home-me" aria-label="Mon profil">
            <Avatar photo={photo} name={student ? `${student.prenom} ${student.nom}` : ""} size={46} />
          </Link>
        </div>
      </header>

      {profile.staleSince && <StaleNote since={profile.staleSince} onRetry={profile.reload} />}
      <SetupCard />
      <HomeAnnouncements />
      {!profile.data ? (
        <Loaded resource={profile} lines={3}>{() => null}</Loaded>
      ) : profile.data.inscription ? (
        <HomeYear now={now} />
      ) : (
        <>
          <EmptyState title="Ton inscription n'est pas encore enregistrée." text="Passe à l'administration de l'école." />
          <TrainingsTile />
        </>
      )}
    </div>
  );
}

/** Ce qui compte aujourd'hui : le prochain cours, puis quatre réponses qui s'ouvrent d'un toucher. */
function HomeYear({ now }: { now: Date }) {
  const timetable = useStudentResource<Timetable>("/etudiant/moi/emploi-du-temps");
  const exams = useStudentResource<Exam[]>("/etudiant/moi/examens");
  const fees = useStudentResource<Fees>("/etudiant/moi/scolarite");
  const attendance = useStudentResource<Attendance>("/etudiant/moi/assiduite");
  const grades = useStudentResource<Grades>("/etudiant/moi/notes");
  // Gardée dès l'accueil : la carte s'affiche ensuite même sans internet.
  const card = useStudentResource<CardInfo>("/etudiant/moi/carte");

  const upcoming = (exams.data ?? []).filter((exam) => new Date(exam.date).getTime() >= startOfToday()).slice(0, 2);
  const latest = grades.data?.notes.slice(0, 3) ?? [];

  return (
    <>
      <Section title="Prochain cours" action={<Link href="/etudiant/cours" className="stu-link">Ma semaine</Link>}>
        {timetable.data ? <NextCourse timetable={timetable.data} now={now} /> : timetable.loading ? <Skeleton lines={1} /> : <Loaded resource={timetable}>{() => null}</Loaded>}
      </Section>

      <nav className="stu-tiles" aria-label="Mon année">
        <Tile href="/etudiant/paiements" tone="green" icon={<Wallet aria-hidden="true" />} label="À payer" {...tileText(fees, feesTile)} />
        <Tile href="/etudiant/notes" tone="violet" icon={<BookOpenCheck aria-hidden="true" />} label="Notes" {...tileText(grades, gradesTile)} />
        <Tile href="/etudiant/absences" tone="pink" icon={<UserX aria-hidden="true" />} label="Absences" {...tileText(attendance, absencesTile)} />
        <Tile href="/etudiant/carte" tone="gold" icon={<IdCard aria-hidden="true" />} label="Ma carte" {...tileText(card, cardTile)} />
        <TrainingsTile />
      </nav>

      {upcoming.length > 0 && (
        <Section title="Prochains devoirs et examens" action={<Link href="/etudiant/examens" className="stu-link">Tout voir</Link>}>
          <div className="stu-list">{upcoming.map((exam) => <ExamCard key={exam.id} exam={exam} />)}</div>
        </Section>
      )}

      {latest.length > 0 && (
        <Section title="Dernières notes" action={<Link href="/etudiant/notes" className="stu-link">Tout voir</Link>}>
          <div className="stu-rows">
            {latest.map((grade) => (
              <div key={grade.id} className="stu-row">
                <div>
                  <strong>{grade.matiere.nom}</strong>
                  <span>{grade.evaluation.libelle}</span>
                </div>
                <b className={gradeTone(grade.valeur, grade.evaluation.bareme)}>{gradeText(grade)}</b>
              </div>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

function NextCourse({ timetable, now }: { timetable: Timetable; now: Date }) {
  const next = nextSlot(timetable.creneaux, now);
  if (!next) return timetable.classe ? <EmptyState title="Aucun cours prévu pour l'instant." /> : <NoClass />;
  const { slot } = next;
  return (
    <Link href="/etudiant/cours" className="stu-next">
      <span className="stu-next-when">{whenText(next)}</span>
      <h3>{slot.matiere}</h3>
      <p><span><Clock size={14} aria-hidden="true" /> {slot.heureDebut} – {slot.heureFin}</span></p>
      <SlotPlace slot={slot} />
      {next.offset === 0 && <SlotTrack status={slotStatus(slot, now)} />}
    </Link>
  );
}

const NoClass = () => <EmptyState title="Tu n'as pas encore de classe." text="Tes cours s'afficheront ici dès que l'école t'en donne une." />;

type TileText = { value: string; note?: string; bad?: boolean };

/** La réponse d'une case de l'accueil ; en attendant les données, des points, puis de quoi ouvrir l'écran. */
const tileText = <T,>(resource: StudentResource<T>, read: (data: T) => TileText): TileText => (resource.data ? read(resource.data) : { value: resource.loading ? "…" : "Ouvrir" });

const feesTile = (data: Fees): TileText => {
  const { lines, now, due, left, next } = sortFees(data);
  if (due > 0) return { value: money(due), note: now.some((line) => line.dateLimite) ? "En retard" : "Pour ton inscription", bad: true };
  if (left > 0) return { value: "Rien", note: next?.dateLimite ? `Ensuite : le ${shortDate(next.dateLimite, { day: "numeric", month: "long" })}` : "Pour l'instant" };
  return lines.length ? { value: "Tout est payé" } : { value: "Rien" };
};

const gradesTile = (data: Grades): TileText => {
  const last = data.resultats.filter((item) => item.disponible).at(-1);
  if (last?.disponible && last.resultat.moyenne !== null) return { value: `${average(last.resultat.moyenne)} / 20`, note: `Moyenne du semestre ${last.semestre}` };
  const count = data.notes.length;
  return count ? { value: `${count} note${count > 1 ? "s" : ""}` } : { value: "Pas encore" };
};

const absencesTile = (data: Attendance): TileText => {
  const late = data.retards.length;
  if (data.nonJustifieesMinutes) return { value: hours(data.totalMinutes), note: `${hours(data.nonJustifieesMinutes)} à justifier`, bad: true };
  return { value: data.totalMinutes ? hours(data.totalMinutes) : "Aucune", note: late ? `${late} retard${late > 1 ? "s" : ""}` : undefined };
};

const cardTile = (data: CardInfo): TileText => (data.carte ? { value: "Montrer" } : { value: "Pas encore prête" });

const trainingsTile = (data: Training[]): TileText => {
  const names = [...new Set(data.map((item) => item.organisme))];
  return { value: "Cours en ligne", note: `${names.slice(0, 3).join(", ")}${names.length > 3 ? "…" : ""}` };
};

/** Les cours choisis par l'école : pour tous, inscrits ou pas encore. Sans rien à montrer, pas de case. */
function TrainingsTile() {
  const trainings = useStudentResource<Training[]>("/etudiant/moi/formations");
  if (trainings.data ? !trainings.data.length : !trainings.loading) return null;
  return <Tile wide href="/etudiant/formations" tone="blue" icon={<GraduationCap aria-hidden="true" />} label="Formations" {...tileText(trainings, trainingsTile)} />;
}

function Tile({ href, tone, icon, label, value, note, bad, wide = false }: TileText & { href: string; tone: string; icon: ReactNode; label: string; wide?: boolean }) {
  return (
    <Link href={href} className={`stu-tile t-${tone}${wide ? " stu-tile-wide" : ""}`}>
      <span className="stu-tile-label">{icon}{label}</span>
      <strong>{value}</strong>
      {note && <small className={bad ? "stu-text-bad" : ""}>{note}</small>}
    </Link>
  );
}

export function gradeTone(value: number | null, scale: number) {
  if (value === null) return "stu-grade";
  const ratio = value / scale;
  return `stu-grade ${ratio >= 0.5 ? "stu-grade-ok" : ratio >= 0.4 ? "stu-grade-warn" : "stu-grade-bad"}`;
}

// ---------- Emploi du temps, devoirs et examens ----------

export function TimetableScreen({ initial }: { initial: "semaine" | "examens" }) {
  const [view, setView] = useState(initial);
  const timetable = useStudentResource<Timetable>("/etudiant/moi/emploi-du-temps");
  const exams = useStudentResource<Exam[]>("/etudiant/moi/examens");
  return (
    <div className="stu-screen">
      <ScreenHeader title={view === "semaine" ? "Emploi du temps" : "Devoirs et examens"} subtitle={timetable.data?.classe ? `Classe ${timetable.data.classe}` : undefined} />
      <div className="stu-segmented">
        <button type="button" aria-pressed={view === "semaine"} className={view === "semaine" ? "on" : ""} onClick={() => setView("semaine")}>Ma semaine</button>
        <button type="button" aria-pressed={view === "examens"} className={view === "examens" ? "on" : ""} onClick={() => setView("examens")}>Devoirs et examens</button>
      </div>
      {view === "semaine"
        ? <Loaded resource={timetable} lines={4}>{(data) => (data.classe ? <Week data={data} /> : <NoClass />)}</Loaded>
        : <Loaded resource={exams} lines={4}>{(data) => <ExamList data={data} />}</Loaded>}
    </div>
  );
}

function Week({ data }: { data: Timetable }) {
  const now = useNow();
  const today = weekday();
  const [day, setDay] = useState(today === 7 ? 1 : today);
  // Date de chaque jour de la semaine affichée (le dimanche : la semaine qui vient).
  const monday = useMemo(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - today + (today === 7 ? 8 : 1));
    return date;
  }, [today]);
  const dateOf = (item: number) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + item - 1);
  const countOf = (item: number) => data.creneaux.filter((slot) => slot.jour === item).length;
  const days = [1, 2, 3, 4, 5, 6].filter((item) => item <= 5 || countOf(item) || item === today);
  const slots = data.creneaux.filter((slot) => slot.jour === day);
  return (
    <>
      <div className="stu-days" role="group" aria-label="Choisir le jour">
        {days.map((item) => (
          <button key={item} type="button" aria-pressed={day === item} aria-label={`${JOURS[item]} ${dateOf(item).getDate()}, ${countOf(item)} cours`} className={`${day === item ? "on" : ""}${item === today ? " today" : ""}${countOf(item) ? " has" : ""}`} onClick={() => setDay(item)}>
            <span>{JOURS[item].slice(0, 3)}</span>
            <b>{dateOf(item).getDate()}</b>
            <i aria-hidden="true" />
          </button>
        ))}
      </div>
      <Section title={day === today ? "Aujourd'hui" : dateOf(day).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}>
        {slots.length ? <div className="stu-list">{slots.map((slot) => <SlotCard key={slot.id} slot={slot} status={slotStatus(slot, now)} />)}</div> : <EmptyState title="Pas de cours ce jour-là." />}
      </Section>
    </>
  );
}

function ExamList({ data }: { data: Exam[] }) {
  const [showPast, setShowPast] = useState(false);
  const today = startOfToday();
  const coming = data.filter((exam) => new Date(exam.date).getTime() >= today);
  const past = data.filter((exam) => new Date(exam.date).getTime() < today).reverse();
  return (
    <>
      {coming.length ? <div className="stu-list">{coming.map((exam) => <ExamCard key={exam.id} exam={exam} />)}</div> : <EmptyState title="Aucun devoir ni examen prévu." />}
      {past.length > 0 && (
        <button type="button" className="stu-more" aria-expanded={showPast} onClick={() => setShowPast((value) => !value)}>{showPast ? "Cacher ceux qui sont passés" : `Voir ceux qui sont passés (${past.length})`}</button>
      )}
      {showPast && <div className="stu-list stu-list-muted">{past.map((exam) => <ExamCard key={exam.id} exam={exam} />)}</div>}
    </>
  );
}

// ---------- Absences et retards ----------

const dayText = (value: string) => shortDate(value, { weekday: "long", day: "numeric", month: "long" });

export function AbsencesScreen() {
  const attendance = useStudentResource<Attendance>("/etudiant/moi/assiduite");
  return (
    <div className="stu-screen">
      <ScreenHeader title="Absences et retards" back="/etudiant/profil" />
      <Loaded resource={attendance} lines={4}>
        {(data) =>
          !data.absences.length && !data.retards.length ? (
            <EmptyState title="Aucune absence, aucun retard." text="Continue comme ça !" />
          ) : (
            <>
              <dl className="stu-figures">
                <div><dt>Absences</dt><dd>{data.totalMinutes ? hours(data.totalMinutes) : "Aucune"}</dd></div>
                <div><dt>À justifier</dt><dd className={data.nonJustifieesMinutes ? "stu-text-bad" : ""}>{data.nonJustifieesMinutes ? hours(data.nonJustifieesMinutes) : "Rien"}</dd></div>
                <div><dt>Retards</dt><dd>{data.retards.length || "Aucun"}</dd></div>
              </dl>
              {data.nonJustifieesMinutes > 0 && <div className="stu-info"><p>Pour justifier une absence, apporte un papier à l&apos;administration de l&apos;école.</p></div>}
              {data.absences.length > 0 && (
                <Section title="Absences">
                  <div className="stu-rows">
                    {data.absences.map((absence) => (
                      <div key={absence.id} className="stu-row">
                        <div>
                          <strong>{absence.matiere}</strong>
                          <span>{dayText(absence.date)}, {absence.heureDebut} ({hours(absence.dureeMinutes)})</span>
                          {absence.motif && <span>{absence.motif}</span>}
                        </div>
                        <Pill tone={absence.justifiee ? "ok" : "bad"}>{absence.justifiee ? "Justifiée" : "À justifier"}</Pill>
                      </div>
                    ))}
                  </div>
                </Section>
              )}
              {data.retards.length > 0 && (
                <Section title="Retards">
                  <div className="stu-rows">
                    {data.retards.map((late) => (
                      <div key={late.id} className="stu-row">
                        <div>
                          <strong>{late.matiere}</strong>
                          <span>{dayText(late.date)}, {late.heureDebut}</span>
                        </div>
                        <Pill tone="warn">{late.minutes} min</Pill>
                      </div>
                    ))}
                  </div>
                </Section>
              )}
            </>
          )
        }
      </Loaded>
    </div>
  );
}
