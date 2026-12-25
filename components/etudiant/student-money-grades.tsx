"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { ReceiptSheet } from "@/components/etudiant/student-receipt";
import { gradeTone } from "@/components/etudiant/student-screens";
import { EmptyState, Loaded, Pill, ScreenHeader, Section } from "@/components/etudiant/student-ui";
import { decisionMark } from "@/lib/decisions";
import { FeePayment, Fees, Grade, Grades, SemesterResult, StudentProfile, average, gradeText, money, paymentTitle, shortDate, useStudentResource } from "@/lib/student-api";
import { FeeLine, sortFees } from "@/lib/student-fees";
import { paymentModeLabel } from "@/lib/types";

// ---------- Notes ----------

type SubjectGroup = { id: string; nom: string; coefficient: number; notes: Grade[] };
type UnitGroup = { code: string; nom: string; credits: number; semestre: number; subjects: SubjectGroup[] };

function groupGrades(notes: Grade[]) {
  const units = new Map<string, UnitGroup>();
  for (const note of notes) {
    const unit = units.get(note.ue.code) ?? { ...note.ue, subjects: [] };
    units.set(note.ue.code, unit);
    let subject = unit.subjects.find((item) => item.id === note.matiere.id);
    if (!subject) {
      subject = { id: note.matiere.id, nom: note.matiere.nom, coefficient: note.matiere.coefficient, notes: [] };
      unit.subjects.push(subject);
    }
    subject.notes.push(note);
  }
  return [...units.values()].sort((first, second) => first.semestre - second.semestre || first.code.localeCompare(second.code));
}

/** Le semestre à montrer d'abord : le dernier où il y a quelque chose à lire. */
const usualSemester = (data: Grades) => ([2, 1].find((item) => data.notes.some((note) => note.ue.semestre === item) || data.resultats.some((result) => result.semestre === item && result.disponible)) ?? 1);

const PILL_TONES = { ok: "ok", wait: "warn", bad: "bad", off: "muted" } as const;

export function GradesScreen() {
  const grades = useStudentResource<Grades>("/etudiant/moi/notes");
  const [chosen, setChosen] = useState<number | null>(null);
  const semester = chosen ?? (grades.data ? usualSemester(grades.data) : 1);
  const groups = useMemo(() => groupGrades(grades.data?.notes ?? []), [grades.data]);

  return (
    <div className="stu-screen">
      <ScreenHeader title="Notes" />
      <div className="stu-segmented">
        {[1, 2].map((item) => (
          <button key={item} type="button" aria-pressed={semester === item} className={semester === item ? "on" : ""} onClick={() => setChosen(item)}>Semestre {item}</button>
        ))}
      </div>
      <Loaded resource={grades} lines={5}>
        {(data) => {
          const result = data.resultats.find((item) => item.semestre === semester);
          const units = groups.filter((unit) => unit.semestre === semester);
          return (
            <>
              {result?.disponible && <SemesterCard result={result} />}
              {!units.length && !result?.disponible ? (
                <EmptyState title={`Pas encore de notes au semestre ${semester}.`} text="Elles s'afficheront ici dès que l'école les aura validées." />
              ) : (
                result && !result.disponible && (
                  <div className="stu-info">
                    <p>{result.message}</p>
                    {result.retenu && <Link href="/etudiant/paiements" className="stu-link">Mes paiements</Link>}
                  </div>
                )
              )}
              {units.map((unit) => (
                <Section key={unit.code} title={unit.nom} action={<span className="stu-muted">{unit.credits} crédit{unit.credits > 1 ? "s" : ""}</span>}>
                  <div className="stu-rows">
                    {unit.subjects.map((subject) => (
                      <div key={subject.id} className="stu-subject">
                        <div className="stu-subject-head">
                          <strong>{subject.nom}</strong>
                          <span>coefficient {subject.coefficient.toLocaleString("fr-FR")}</span>
                        </div>
                        {subject.notes.map((note) => (
                          <div key={note.id} className="stu-row stu-row-compact">
                            <div>
                              <span>{note.evaluation.libelle}</span>
                              {note.evaluation.date && <small>{shortDate(note.evaluation.date, { day: "numeric", month: "long" })}</small>}
                            </div>
                            <b className={gradeTone(note.valeur, note.evaluation.bareme)}>{gradeText(note)}</b>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </Section>
              ))}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

/** Le résultat du semestre, une fois validé par l'école. */
function SemesterCard({ result }: { result: Extract<SemesterResult, { disponible: true }> }) {
  const { moyenne, creditsAcquis, creditsTotal, rang, mention, decision } = result.resultat;
  const mark = decisionMark(decision);
  return (
    <section className="stu-total">
      <div className="stu-total-head">
        <div>
          <span>Ta moyenne</span>
          <strong>{moyenne !== null ? average(moyenne) : "—"}<small>/ 20</small></strong>
        </div>
        <Pill tone={PILL_TONES[mark.tone]}>{mark.text}</Pill>
      </div>
      <dl className="stu-figures">
        <div><dt>Crédits</dt><dd>{creditsAcquis} / {creditsTotal}</dd></div>
        <div><dt>Ton rang</dt><dd>{rang ? `${rang}${rang === 1 ? "er" : "e"} / ${result.classe.effectif}` : "—"}</dd></div>
        <div><dt>La classe</dt><dd>{result.classe.moyenne !== null ? average(result.classe.moyenne) : "—"}</dd></div>
      </dl>
      {mention && <p className="stu-muted">Mention {mention}</p>}
    </section>
  );
}

// ---------- Paiements ----------

const longDay = (value: string) => shortDate(value, { day: "numeric", month: "long" });

export function FeesScreen() {
  const fees = useStudentResource<Fees>("/etudiant/moi/scolarite");
  const [tab, setTab] = useState<"payer" | "recus">("payer");
  const [receipt, setReceipt] = useState<FeePayment | null>(null);
  const profile = useStudentResource<StudentProfile>("/etudiant/moi");

  // Arrivée depuis la notification « Paiement reçu » : le reçu s'ouvre directement.
  const payments = fees.data?.paiements;
  const settled = !fees.loading;
  useEffect(() => {
    // Attend la réponse du serveur : la copie gardée sur l'appareil n'a pas encore ce paiement.
    if (!payments || !settled) return;
    const wanted = new URLSearchParams(window.location.search).get("recu");
    if (!wanted) return;
    const found = payments.find((payment) => payment.id === wanted);
    window.history.replaceState(null, "", "/etudiant/paiements");
    if (!found) return;
    queueMicrotask(() => {
      setTab("recus");
      setReceipt(found);
    });
  }, [payments, settled]);

  return (
    <div className="stu-screen">
      <ScreenHeader title="Paiements" subtitle={fees.data ? `Année ${fees.data.anneeScolaire}` : undefined} />
      <Loaded resource={fees} lines={5}>
        {(data) => {
          // L'argent gardé pour un autre frais n'a pas de reçu à lui : le reçu, c'est celui du jour où il a été donné.
          const receipts = data.paiements.filter((payment) => payment.type !== "REPORT");
          return (
            <>
              <DueCard fees={data} />
              <ScholarshipCard fees={data} />
              <div className="stu-segmented">
                <button type="button" aria-pressed={tab === "payer"} className={tab === "payer" ? "on" : ""} onClick={() => setTab("payer")}>À payer</button>
                <button type="button" aria-pressed={tab === "recus"} className={tab === "recus" ? "on" : ""} onClick={() => setTab("recus")}>Mes reçus{receipts.length ? ` (${receipts.length})` : ""}</button>
              </div>
              {tab === "payer" ? <FeeLines fees={data} /> : <Receipts payments={receipts} onOpen={setReceipt} />}
              {receipt && <ReceiptSheet payment={receipt} student={profile.data?.etudiant ?? null} dossier={data.dossier ?? null} onClose={() => setReceipt(null)} />}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

/** La seule question qui compte : combien payer maintenant. */
function DueCard({ fees }: { fees: Fees }) {
  const { lines, due, left, paid, total, next } = sortFees(fees);
  if (!lines.length) return <EmptyState title="Tes frais ne sont pas encore fixés." text="Ils s'afficheront ici dès que l'école les aura notés." />;
  const ratio = total ? Math.min(100, Math.round((paid / total) * 100)) : 100;
  const tooMuch = fees.situation?.tropPercu ?? 0;
  return (
    <section className="stu-total">
      <div className="stu-total-head">
        {due > 0 ? (
          <div><span>À payer maintenant</span><strong>{money(due)}</strong><p>À la caisse de l&apos;école.</p></div>
        ) : left > 0 ? (
          <div><span>Pour l&apos;instant</span><strong>Rien à payer</strong>{next?.dateLimite && <p>Ensuite : {next.libelle}, {money(next.reste)}, avant le {longDay(next.dateLimite)}.</p>}</div>
        ) : (
          <div><span>Année {fees.anneeScolaire}</span><strong>Tout est payé</strong><p>Merci !</p></div>
        )}
      </div>
      <div>
        <div className="stu-progress" role="progressbar" aria-valuenow={ratio} aria-valuemin={0} aria-valuemax={100} aria-label="Part déjà payée">
          <span style={{ width: `${ratio}%` }} />
        </div>
        <p className="stu-progress-text">{money(paid)} payés sur {money(total)} pour l&apos;année</p>
      </div>
      {tooMuch > 0 && <p className="stu-progress-text">Tu as payé {money(tooMuch)} en trop : passe à la caisse.</p>}
    </section>
  );
}

function FeeLines({ fees }: { fees: Fees }) {
  const [showDone, setShowDone] = useState(false);
  const { now, later, done } = sortFees(fees);
  return (
    <>
      {now.length > 0 && (
        <Section title="Maintenant">
          <div className="stu-rows">{now.map((line) => <FeeRow key={line.id} line={line} late />)}</div>
        </Section>
      )}
      {later.length > 0 && (
        <Section title="Plus tard">
          <div className="stu-rows">{later.map((line) => <FeeRow key={line.id} line={line} />)}</div>
        </Section>
      )}
      {done.length > 0 && (
        <button type="button" className="stu-more" aria-expanded={showDone} onClick={() => setShowDone((value) => !value)}>{showDone ? "Cacher ce qui est payé" : `Voir ce qui est payé (${done.length})`}</button>
      )}
      {showDone && (
        <div className="stu-rows">
          {done.map((line) => (
            <div key={line.id} className="stu-row">
              <div><strong>{line.libelle}</strong></div>
              <Pill tone="ok">{line.montant > 0 ? `${money(line.montant)} payés` : "Rien à payer"}</Pill>
            </div>
          ))}
        </div>
      )}
      <p className="stu-footnote">Une erreur ? Montre ton reçu à la caisse.</p>
    </>
  );
}

function FeeRow({ line, late = false }: { line: FeeLine; late?: boolean }) {
  return (
    <div className="stu-row">
      <div>
        <strong>{line.libelle}</strong>
        {line.dateLimite && <span className={late ? "stu-text-bad" : ""}>{late ? "En retard depuis le" : "Avant le"} {longDay(line.dateLimite)}</span>}
        {line.paye > 0 && <span>{money(line.paye)} déjà payés sur {money(line.montant)}</span>}
      </div>
      <b className="stu-amount">{money(line.reste)}</b>
    </div>
  );
}

function Receipts({ payments, onOpen }: { payments: FeePayment[]; onOpen: (payment: FeePayment) => void }) {
  if (!payments.length) return <EmptyState title="Pas encore de reçu." text="Chaque paiement fait à la caisse s'affichera ici." />;
  return (
    <div className="stu-rows">
      {payments.map((payment) => (
        <button type="button" key={payment.id} className="stu-row stu-row-button" onClick={() => onOpen(payment)} aria-label={`Voir le reçu : ${paymentTitle(payment)}, ${money(Math.abs(payment.montant))}`}>
          <div>
            <strong>{paymentTitle(payment)}</strong>
            <span>{shortDate(payment.date, { day: "numeric", month: "long", year: "numeric" })}{payment.mode ? `, ${paymentModeLabel(payment.mode).toLowerCase()}` : ""}</span>
          </div>
          <b className="stu-amount">{money(Math.abs(payment.montant))}</b>
          <ChevronRight size={18} className="stu-row-chevron" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** Ce que la bourse change, en clair : l'étudiant voit qu'elle est bien prise en compte. */
function ScholarshipCard({ fees }: { fees: Fees }) {
  const situation = fees.situation;
  if (!situation || (!fees.bourse && (fees.reductionIndividuelle === null || fees.reductionIndividuelle === undefined))) return null;
  const months = situation.mensualites.length;
  const price = situation.mensualites[0]?.montant ?? 0;
  const normal = fees.tarifNormal ?? null;
  const allMonths = fees.nombreMoisNormal ?? 0;
  const yearDue = situation.mensualites.reduce((sum, line) => sum + line.montant, 0);
  const saved = normal !== null && allMonths ? Math.max(0, normal * allMonths - yearDue) : 0;
  const detail =
    fees.bourse?.mode === "MOIS_FIXES"
      ? `Tu paies seulement ${months} mois${allMonths ? ` sur ${allMonths}` : ""}${price ? `, à ${money(price)} le mois` : ""}.`
      : price
        ? `Tu paies ${money(price)} par mois${normal !== null && normal > price ? ` au lieu de ${money(normal)}` : ""}.`
        : "Tu ne paies pas les mois de cours.";
  return (
    <div className="stu-scholarship">
      <span className="stu-scholarship-tag">{fees.bourse ? "Boursier" : "Réduction"}</span>
      <div>
        {fees.bourse && <strong>Bourse {fees.bourse.nom.replace(/^bourse\s+/i, "")}</strong>}
        <p>{detail}</p>
        {saved > 0 && <p className="stu-scholarship-saved">Tu économises {money(saved)} cette année.</p>}
      </div>
    </div>
  );
}
