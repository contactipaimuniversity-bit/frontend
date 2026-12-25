"use client";

import { FileBadge, Printer, School } from "lucide-react";
import { Facts, LoadingBlock, number, personName, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { Journey, journeyPdf, unitOutcome } from "@/lib/pdf-docs";
import { logPrint } from "@/lib/print-log";
import { decisionMark, rankText } from "@/lib/results";
import { navigateTo, pathForClass } from "@/lib/routes";
import { SheetEnrollment, left } from "@/lib/students";
import { Person, User, formatDate } from "@/lib/types";

// Les études d'une personne : sa classe, ses absences, ses résultats, année par année.

function DecisionMark({ decision }: { decision: string }) {
  const mark = decisionMark(decision);
  return <em className={`mark ${mark.tone}`}>{mark.text}</em>;
}

export function SchoolTab({ person, enrollment, user, signal, onPlace, onCertificate }: { person: Person; enrollment: SheetEnrollment; user: User | null; signal: number; onPlace: () => void; onCertificate: () => void }) {
  const journey = useLoad<Journey>(`/deliberations/etudiants/${person.id}/parcours`, signal);
  const action = useAction();
  const data = journey.data;
  const years = data?.annees ?? [];
  const year = years.find((item) => item.inscriptionId === enrollment.inscriptionId);
  const closed = years.filter((item) => item.semestres.length || item.resultat);
  const withheld = closed.find((item) => item.retenue);
  const gone = left(enrollment);
  const canChoose = hasAccess(user, "academics", "edit");
  const print = () => action.run(async () => {
    if (!data) return;
    await journeyPdf(data, `releve-cumule-${data.etudiant.matricule ?? data.etudiant.nom}.pdf`);
    logPrint({ typeDocument: "RELEVE_NOTES", mode: "PDF", dossierType: "inscription", dossierId: closed[closed.length - 1].inscriptionId, libelle: `${personName(data.etudiant)} · relevé cumulé`, reference: data.etudiant.matricule });
  });
  return (
    <>
      <section className="sheet-part">
        <h2>Classe</h2>
        <p className="big-money"><strong>{enrollment.classe?.nom ?? "Pas encore de classe"}</strong> {enrollment.filiere}, {enrollment.niveau}, {enrollment.annee}</p>
        {year && <Facts items={[
          ["Absences", year.absences.total > 0 ? `${number(year.absences.total, 1)} h, dont ${number(year.absences.injustifiees, 1)} h sans excuse` : "Aucune"],
          ["Crédits obtenus", data && data.credits.acquis > 0 ? String(data.credits.acquis) : null],
          ["Classes suivies cette année", (year.historique?.length ?? 0) > 1 ? <>{year.historique!.map((item) => <span key={`${item.classe.id}-${item.du}`} className="fact-line">{item.classe.nom}, {item.au ? `du ${formatDate(item.du)} au ${formatDate(item.au)}` : `depuis le ${formatDate(item.du)}`}{item.motif ? ` (${item.motif})` : ""}</span>)}</> : null],
        ]} />}
        <div className="sheet-links">
          {!gone && !enrollment.classe && (canChoose || hasAccess(user, "enrollments", "edit")) && <button type="button" className="primary-button compact" onClick={onPlace}><School size={18} aria-hidden="true" /> Mettre en classe</button>}
          {!gone && enrollment.classe && canChoose && <button type="button" className="link-button" onClick={onPlace}><School size={17} aria-hidden="true" /> Changer de classe</button>}
          {enrollment.classe && hasAccess(user, "academics") && <button type="button" className="link-button" onClick={() => navigateTo(pathForClass(enrollment.classe!.id))}>Voir toute la classe</button>}
          {!gone && <button type="button" className="link-button" onClick={onCertificate}><FileBadge size={17} aria-hidden="true" /> Imprimer un certificat</button>}
        </div>
      </section>
      <section className="sheet-part">
        <h2>Résultats</h2>
        {journey.error && !data ? <p className="form-error">{journey.error}</p> : !data ? <LoadingBlock lines={4} /> : !closed.length ? <p className="quiet-note">Pas encore de résultat : les moyennes s&apos;affichent ici à la fin de chaque semestre.</p> : (
          <>
            {[...closed].reverse().map((item) => (
              <div key={item.inscriptionId} className="result-year">
                <h3>{item.annee} · {item.classe?.nom ?? item.niveau}{item.resultat && <DecisionMark decision={item.resultat.decision} />}</h3>
                {item.resultat && <p className="quiet-note">Moyenne de l&apos;année : <strong>{number(item.resultat.moyenne)} / 20</strong>{item.resultat.rang ? `, ${rankText(item.resultat.rang)} sur ${item.resultat.effectif}` : ""}{item.resultat.mention ? `, mention ${item.resultat.mention}` : ""}. Crédits : {item.resultat.creditsAcquis} sur {item.resultat.creditsTotal}.</p>}
                {item.semestres.map((semester) => (
                  <details key={semester.semestre} className="sheet-more">
                    <summary>Semestre {semester.semestre} : {number(semester.moyenne)} / 20 <DecisionMark decision={semester.decision} /></summary>
                    <div className="table-wrap"><table className="plain-table">
                      <thead><tr><th>Unité</th><th>Moyenne</th><th>Crédits</th><th>Résultat</th></tr></thead>
                      <tbody>{semester.unites.map((unit) => <tr key={unit.code}><td className="strong-cell">{unit.nom}<small className="cell-detail">{unit.matieres.map((subject) => `${subject.nom} ${number(subject.moyenne)}`).join(" · ")}</small></td><td>{number(unit.moyenne)}</td><td>{unit.credits}</td><td><em className={`mark ${unit.statut === "ACQUISE" ? "ok" : unit.statut === "DETTE" ? "wait" : "bad"}`}>{unitOutcome(unit)}</em></td></tr>)}</tbody>
                    </table></div>
                  </details>
                ))}
              </div>
            ))}
            {data.credits.dettes.length > 0 && <p className="notice warn">À rattraper : {data.credits.dettes.map((debt) => `${debt.nom} (${debt.niveau}, ${debt.credits} crédits)`).join(", ")}.</p>}
            {withheld ? <p className="notice warn">Le relevé de notes n&apos;est pas remis : {withheld.retenue}</p> : <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void print()}><Printer size={17} aria-hidden="true" /> Imprimer le relevé de toutes ses années</button>}
          </>
        )}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
      </section>
    </>
  );
}
