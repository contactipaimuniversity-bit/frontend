"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { NoYear } from "@/components/academic-structure-page";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, Filters, LoadingBlock, PageActions, number, useKept, useLoad } from "@/components/ui-kit";
import { canAccessView } from "@/lib/access";
import { tablePdf } from "@/lib/pdf-docs";
import { printTask } from "@/lib/print-progress";
import { navigateTo, pathForResults, pathForView } from "@/lib/routes";
import type { AcademicYear } from "@/lib/school";
import { User } from "@/lib/types";

// Les chiffres des études : qui réussit, qui sont les étudiants, où en sont les cours.

type Distribution = Array<{ libelle: string; total: number }>;
type Rate = { effectif: number; reussis: number; taux: number | null; moyenne: number | null; admisAvecDettes: number; ajournes: number } | null;
type ClassRate = { classeId: string; classe: string; filiere: string; pole: string; niveau: string; effectif: number; semestre1: Rate; semestre2: Rate; annuel: Rate };
type Stats = {
  annee: AcademicYear | null;
  annees: AcademicYear[];
  evolution: Array<{ annee: string; inscrits: number }>;
  effectifs?: { inscrits: number; actifs: number; abandons: number; boursiers: number; sansClasse: number; parNiveau: Distribution; parFiliere: Distribution; parPole: Distribution; parSexe: Distribution };
  dettes?: { etudiants: number; unites: number };
  reussite?: ClassRate[];
  assiduite?: { heuresTenues: number; tauxAbsence: number | null; tauxAbsenceInjustifiee: number | null };
  enseignement?: { cours: number; coursSansEnseignant: number; enseignants: number; etudiantsParEnseignant: number | null; heuresPrevues: number; heuresFaites: number; avancement: number | null };
};
type View = "reussite" | "etudiants" | "cours";
type Split = "parFiliere" | "parNiveau" | "parPole" | "parSexe" | "annees";
const SPLITS: Record<Split, string> = { parFiliere: "Par filière", parNiveau: "Par niveau", parPole: "Par pôle", parSexe: "Femmes et hommes", annees: "D'une année à l'autre" };

const percent = (value: number | null | undefined) => (value === null || value === undefined ? "" : `${number(value, 0)} %`);
const people = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

export function StudyStatsPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const [yearId, setYearId] = useKept("etudes:annee", "");
  const [view, setView] = useKept<View>("etudes:vue", "reussite");
  const [split, setSplit] = useState<Split>("parFiliere");
  const stats = useLoad<Stats>(`/deliberations/statistiques${yearId ? `?anneeId=${yearId}` : ""}`, refreshSignal);
  const data = stats.data;
  if (!data) return <div className="content-scroll">{stats.error ? <p className="notice warn">{stats.error}</p> : <LoadingBlock lines={8} />}</div>;
  if (!data.annee || !data.effectifs || !data.enseignement || !data.assiduite) return <div className="content-scroll"><NoYear user={user} onOpened={stats.reload} /></div>;
  const { effectifs, enseignement, assiduite } = data;
  const year = data.annee.libelle;
  const known = (data.reussite ?? []).filter((line) => line.semestre1 || line.semestre2 || line.annuel);
  const bars = split === "annees" ? data.evolution.map((item) => ({ libelle: item.annee, total: item.inscrits })) : effectifs[split];
  const facts: Array<[string, string | null]> = [
    ["Heures de cours données", `${number(enseignement.heuresFaites, 0)} h${enseignement.heuresPrevues ? ` sur ${number(enseignement.heuresPrevues, 0)} h prévues (${percent(enseignement.avancement) || "0 %"})` : ""}`],
    ["Professeurs", enseignement.enseignants ? `${enseignement.enseignants}${enseignement.etudiantsParEnseignant ? `, soit ${number(enseignement.etudiantsParEnseignant, 0)} étudiants pour un professeur` : ""}` : "Aucun pour l'instant"],
    ["Heures manquées par les étudiants", assiduite.tauxAbsence === null ? "Pas encore d'appel" : `${percent(assiduite.tauxAbsence)}, dont ${percent(assiduite.tauxAbsenceInjustifiee)} sans excuse`],
    ["Matières", `${enseignement.cours}${enseignement.coursSansEnseignant ? `, dont ${enseignement.coursSansEnseignant} sans professeur` : ""}`],
  ];
  return (
    <div className="content-scroll">
      <PageActions>{(view !== "reussite" || known.length > 0) && <button type="button" className="secondary-button" onClick={() => void print()}><Printer size={18} aria-hidden="true" /> Imprimer</button>}</PageActions>
      <div className="list-tools">
        <Filters label="Chiffres" value={view} onChange={setView} choices={[{ value: "reussite", label: "Réussite" }, { value: "etudiants", label: "Étudiants" }, { value: "cours", label: "Cours" }]} />
        {view === "etudiants" && <select aria-label="Comment les compter" value={split} onChange={(event) => setSplit(event.target.value as Split)}>{(Object.keys(SPLITS) as Split[]).map((key) => <option key={key} value={key}>{SPLITS[key]}</option>)}</select>}
        {data.annees.length > 1 && <select aria-label="Année" value={data.annee.id} onChange={(event) => setYearId(event.target.value)}>{data.annees.map((item) => <option key={item.id} value={item.id}>{item.libelle}</option>)}</select>}
      </div>
      {view === "reussite" ? <Success lines={known} total={data.reussite?.length ?? 0} owed={data.dettes?.etudiants ?? 0} user={user} /> : view === "etudiants" ? (
        <>
          <p className="big-money"><strong>{people(effectifs.actifs, "étudiant", "étudiants")}</strong> en {year}, dont {people(effectifs.boursiers, "boursier", "boursiers")}{effectifs.abandons ? `. ${effectifs.abandons > 1 ? `${effectifs.abandons} ont` : "Un étudiant a"} quitté l'école` : ""}.</p>
          <BarLines items={bars} />
        </>
      ) : (
        <>
          <section className="sheet-part"><Facts items={facts} /></section>
          {enseignement.coursSansEnseignant > 0 && canAccessView(user, "Tableau de bord académique") && <p className="notice"><span>{enseignement.coursSansEnseignant > 1 ? `${enseignement.coursSansEnseignant} matières n'ont pas de professeur.` : "Une matière n'a pas de professeur."}</span><button type="button" className="secondary-button" onClick={() => navigateTo(pathForView("Tableau de bord académique"))}>Les voir</button></p>}
        </>
      )}
    </div>
  );

  // On imprime ce qu'on regarde.
  function print() {
    return printTask("Préparation du document…", () => {
      if (view === "etudiants") {
        const rows: Array<Array<string | number>> = [];
        const groupRows: number[] = [];
        for (const key of Object.keys(SPLITS) as Split[]) {
          groupRows.push(rows.length);
          rows.push([SPLITS[key]], ...(key === "annees" ? data!.evolution.map((item) => [item.annee, item.inscrits]) : effectifs[key].map((item) => [item.libelle, item.total])));
        }
        return tablePdf({
          title: "LES ÉTUDIANTS EN CHIFFRES", subtitle: `Année ${year} · ${people(effectifs.actifs, "étudiant", "étudiants")}, dont ${people(effectifs.boursiers, "boursier", "boursiers")}`, fileName: `etudiants-chiffres-${year}.pdf`,
          columns: [{ label: "", width: 140 }, { label: "Étudiants", width: 40, align: "right" }], rows, groupRows,
        });
      }
      if (view === "cours") return tablePdf({ title: "LES COURS EN CHIFFRES", subtitle: `Année ${year}`, fileName: `cours-chiffres-${year}.pdf`, columns: [{ label: "Cours", width: 70 }, { label: "Depuis le début de l'année", width: 110 }], rows: facts });
      return tablePdf({
        title: "RÉUSSITE PAR CLASSE", subtitle: `Année ${year}`, fileName: `reussite-${year}.pdf`,
        columns: [
          { label: "Classe", width: 34 }, { label: "Filière", width: 55 }, { label: "Étudiants", width: 20, align: "right" }, { label: "Semestre 1", width: 24, align: "right" }, { label: "Semestre 2", width: 24, align: "right" },
          { label: "Année réussie", width: 28, align: "right" }, { label: "Dont à rattraper", width: 30, align: "right" }, { label: "Année à refaire", width: 28, align: "right" }, { label: "Moyenne", width: 20, align: "right" },
        ],
        rows: known.map((line) => [line.classe, line.filiere, line.effectif, percent(line.semestre1?.taux), percent(line.semestre2?.taux), line.annuel ? `${line.annuel.reussis} (${percent(line.annuel.taux)})` : "", line.annuel?.admisAvecDettes, line.annuel?.ajournes, line.annuel?.moyenne === null || !line.annuel ? "" : number(line.annuel.moyenne)]),
      });
    });
  }
}

/** La réussite, classe par classe : les plus en difficulté d'abord. */
function Success({ lines, total, owed, user }: { lines: ClassRate[]; total: number; owed: number; user: User | null }) {
  const canOpen = canAccessView(user, "Délibérations");
  const last = (line: ClassRate) => line.annuel ?? line.semestre2 ?? line.semestre1!;
  const sorted = [...lines].sort((a, b) => (last(a).taux ?? 0) - (last(b).taux ?? 0) || a.classe.localeCompare(b.classe, "fr", { numeric: true }));
  const closed = lines.flatMap((line) => (line.annuel ? [line.annuel] : []));
  const [passed, all] = [closed.reduce((sum, line) => sum + line.reussis, 0), closed.reduce((sum, line) => sum + line.effectif, 0)];
  const row = (line: ClassRate): ListItem<ClassRate> => {
    const { taux } = last(line);
    const period = line.annuel ? "ont réussi l'année" : line.semestre2 ? "ont validé le semestre 2" : "ont validé le semestre 1";
    return {
      key: line.classeId, name: line.classe, row: line,
      detail: [line.filiere, ...(line.annuel || line.semestre2 ? [line.semestre1 && `semestre 1 : ${percent(line.semestre1.taux)}`, line.annuel && line.semestre2 && `semestre 2 : ${percent(line.semestre2.taux)}`] : [])].filter(Boolean).join(", "),
      marks: [{ text: `${percent(taux)} ${period}`, tone: (taux ?? 0) >= 50 ? "ok" : "bad" }],
    };
  };
  if (!lines.length) return <div className="list-empty"><p>Pas encore de résultat cette année. Les chiffres viennent ici dès que les résultats d&apos;une classe sont validés.</p>{canOpen && <button type="button" className="secondary-button" onClick={() => navigateTo(pathForView("Délibérations"))}>Voir où en sont les classes</button>}</div>;
  return (
    <>
      {all > 0 && <p className="big-money"><strong>{Math.round((passed / all) * 100)} %</strong> des étudiants ont réussi l&apos;année ({passed} sur {all}).</p>}
      {owed > 0 && <p className="notice"><span>{owed > 1 ? `${owed} étudiants ont` : "Un étudiant a"} encore des matières à rattraper.</span>{canOpen && <button type="button" className="secondary-button" onClick={() => navigateTo(`${pathForView("Délibérations")}?voir=rattrapage`)}>Voir la liste</button>}</p>}
      <ListRows faces={false} onOpen={canOpen ? (line) => navigateTo(pathForResults(line.classeId, line.annuel ? 0 : line.semestre2 ? 2 : 1)) : undefined} items={sorted.map(row)} empty={null} />
      {total > lines.length && <p className="quiet-note">{total - lines.length > 1 ? `${total - lines.length} autres classes n'ont` : "Une autre classe n'a"} pas encore de résultat validé.</p>}
    </>
  );
}

/** Des nombres côte à côte, avec leur longueur pour les comparer d'un coup d'œil. */
export function BarLines({ items }: { items: Distribution }) {
  const max = Math.max(1, ...items.map((item) => item.total));
  if (!items.length) return <p className="quiet-note">Rien à compter pour l&apos;instant.</p>;
  return <ul className="bar-lines">{items.map((item) => <li key={item.libelle}><span>{item.libelle}</span><i aria-hidden="true"><i style={{ width: `${(item.total / max) * 100}%` }} /></i><b>{number(item.total, 0)}</b></li>)}</ul>;
}
