"use client";

import { useEffect, useRef, useState } from "react";
import { canAccessView, hasAccess, type AccessArea } from "@/lib/access";
import { apiFetch, lastWriteAt, readBehind } from "@/lib/api";
import { dayWords } from "@/lib/staff";
import { pathForView } from "@/lib/routes";
import { User, ViewName, formatMoney } from "@/lib/types";

/** Ce qui attend l'utilisateur, dit en une phrase, avec l'écran où le faire. */
export type WorkItem = {
  key: string;
  /** La phrase affichée : « 12 étudiants n'ont pas encore payé décembre ». */
  label: string;
  count: number;
  view: ViewName;
  path: string;
  /** alert : en retard ou bloquant ; warn : à faire ; info : à savoir. */
  tone: "alert" | "warn" | "info";
};

/** Sans droit indiqué, la source concerne tout le monde. */
type Source = { areas: AccessArea[]; load: (user: User, read: typeof readBehind) => Promise<WorkItem[]> };
/** Le travail trouvé, et le nombre de rubriques qui n'ont pas pu être vérifiées. */
export type Work = { items: WorkItem[]; unchecked: number };

const item = (key: string, label: string, count: number, view: ViewName, tone: WorkItem["tone"], query = ""): WorkItem => ({ key, label, count, view, path: `${pathForView(view)}${query ? `?${query}` : ""}`, tone });
/** « 1 demande », « 3 demandes » : le mot suit le nombre. */
const some = (count: number, one: string, many = `${one}s`) => `${count} ${count > 1 ? many : one}`;

type ExpenseCounters = { brouillons: number; rejetees: number; aValider: number; aExecuter: number };
type AFaire = { relances?: { total: number }; entretiens?: { total: number }; incomplets?: { total: number; etudiants?: number; demandes?: number } };
type AcademicToday = {
  cours: { aPointer: number } | null;
  evaluations: { aValider: unknown[]; enRetard: unknown[]; fichesAGenerer: unknown[] } | null;
  assiduite?: { total: number };
  aCompleter?: { inscriptionsSansClasse: number; coursSansEnseignant: number };
};
type HrDashboard = { congesEnAttente: number; contratsExpirant: unknown[]; sansContrat: number };
type PayPeriod = { annee: number; mois: number; statut: string; prepareParId: string };
type MyEvaluations = { evaluations: Array<{ employeLe: string | null; campagne: { etat: string; dateFin: string } }> };

// Chaque source n'est interrogée que si l'utilisateur a l'un des droits indiqués ;
// le serveur restreint ensuite les compteurs à ce qui le concerne.
const SOURCES: Source[] = [
  {
    areas: ["expenses", "expense-approval", "expense-final-approval", "expense-payment"],
    load: async (user, read) => {
      const counters = await read<ExpenseCounters>("/depenses/compteurs", { skipCache: true });
      // Qui valide paie au même endroit ; qui paie seulement a sa propre page, avec la livraison et la facture.
      const validates = canAccessView(user, "Validation des dépenses");
      return [
        item("depenses-rejetees", `${some(counters.rejetees, "demande de dépense refusée", "demandes de dépense refusées")}, à corriger`, counters.rejetees, "États de besoin", "alert"),
        item("depenses-brouillons", `${some(counters.brouillons, "demande de dépense commencée", "demandes de dépense commencées")}, pas encore ${counters.brouillons > 1 ? "envoyées" : "envoyée"}`, counters.brouillons, "États de besoin", "warn"),
        item("depenses-a-valider", `${some(counters.aValider, "dépense")} à valider`, counters.aValider, "Validation des dépenses", "warn"),
        validates
          ? item("depenses-a-executer", `${some(counters.aExecuter, "dépense acceptée", "dépenses acceptées")} à payer`, counters.aExecuter, "Validation des dépenses", "warn")
          : item("depenses-a-executer", `${some(counters.aExecuter, "achat accepté", "achats acceptés")} à recevoir ou à payer`, counters.aExecuter, "Exécution des dépenses", "warn"),
      ];
    },
  },
  {
    areas: ["payments"],
    load: async (_, read) => {
      const [unassigned, monthly] = await Promise.all([
        read<unknown[]>("/paiements/non-affectes", { skipCache: true }),
        read<{ nonPayes: number; mois: { libelle: string; dateLimite: string } | null; depasse: boolean }>("/rapports/mensualites", { skipCache: true }),
      ]);
      const month = monthly.mois?.libelle.toLowerCase() ?? "ce mois";
      return [
        item("paiements-a-affecter", `${some(unassigned.length, "paiement")} dont on ne sait pas ce ${unassigned.length > 1 ? "qu'ils règlent" : "qu'il règle"}`, unassigned.length, "Paiements", "alert", "vue=journal"),
        item("mensualites-non-payees", `${some(monthly.nonPayes, "étudiant")} ${monthly.nonPayes > 1 ? "n'ont" : "n'a"} pas encore payé ${month}`, monthly.nonPayes, "Paiements", monthly.depasse ? "alert" : "warn", "vue=mensualites"),
      ];
    },
  },
  {
    areas: ["payment-validation"],
    load: async (_, read) => {
      const handover = await read<{ enAttente: number; montant: number }>("/paiements/remises/compteur", { skipCache: true });
      return [item("encaissements-a-valider", `${formatMoney(handover.montant)} remis par la caisse, à confirmer`, handover.enAttente, "Validation des encaissements", "warn")];
    },
  },
  {
    areas: ["dashboard-followups", "dashboard-interviews", "dashboard-incomplete"],
    load: async (user, read) => {
      const todo = await read<AFaire>("/rapports/a-faire", { skipCache: true });
      const [calls, interviews, students, applications] = [todo.relances?.total ?? 0, todo.entretiens?.total ?? 0, todo.incomplets?.etudiants ?? 0, todo.incomplets?.demandes ?? 0];
      const lists = canAccessView(user, "Étudiants");
      return [
        item("prospects-a-relancer", `${some(calls, "personne intéressée", "personnes intéressées")} à rappeler`, calls, "Prospects", "warn"),
        item("entretiens", `${some(interviews, "entretien")} dans les 7 jours`, interviews, "Demandes de bourse", "info", "statut=ENTRETIEN_PROGRAMME"),
        item("pieces-etudiants", `${some(students, "étudiant doit", "étudiants doivent")} encore apporter une pièce`, students, lists ? "Étudiants" : "Rapports", "info", lists ? "manque=pieces" : "vue=pieces"),
        item("pieces-demandes", `${some(applications, "demande")} de bourse où il manque une pièce`, applications, "Demandes de bourse", "info", "manque=pieces"),
      ];
    },
  },
  {
    areas: ["prospects"],
    load: async (_, read) => {
      const summary = await read<{ aContacter: number }>("/futurs-etudiants/synthese", { skipCache: true });
      return [item("futurs-a-contacter", `${some(summary.aContacter, "lycéen")} à appeler`, summary.aContacter, "Futurs étudiants", "warn")];
    },
  },
  {
    areas: ["academics", "teaching", "grades", "deliberations"],
    load: async (_, read) => {
      const today = await read<AcademicToday>("/academique/tableau-de-bord", { skipCache: true });
      const [toCheck, ready, late, sheets, absences, unplaced] = [today.cours?.aPointer ?? 0, today.evaluations?.aValider.length ?? 0, today.evaluations?.enRetard.length ?? 0, today.evaluations?.fichesAGenerer.length ?? 0, today.assiduite?.total ?? 0, today.aCompleter?.inscriptionsSansClasse ?? 0];
      return [
        item("notes-manquantes", `${some(late, "devoir passé", "devoirs passés")} où il manque des notes`, late, "Tableau de bord académique", "alert"),
        item("notes-a-valider", `${some(ready, "devoir")} à valider : toutes les notes sont là`, ready, "Tableau de bord académique", "warn"),
        item("fiches-anonymat", `${some(sheets, "examen")} de la semaine sans numéros d'anonymat`, sheets, "Tableau de bord académique", "warn"),
        item("inscrits-sans-classe", `${some(unplaced, "étudiant")} sans classe`, unplaced, "Étudiants", "warn", "classe=aucune"),
        item("cours-a-emarger", `L'appel reste à faire pour ${toCheck} cours d'aujourd'hui`, toCheck, "Enseignement", "warn", "vue=cahier"),
        item("alertes-absences", `${some(absences, "étudiant")} trop souvent ${absences > 1 ? "absents" : "absent"}`, absences, "Tableau de bord académique", "info"),
      ];
    },
  },
  {
    areas: ["hr"],
    load: async (_, read) => {
      const hr = await read<HrDashboard>("/rh/tableau-de-bord", { skipCache: true });
      return [
        item("sans-contrat", `${some(hr.sansContrat, "employé")} sans contrat : pas de salaire possible`, hr.sansContrat, "Personnel", "alert", "vue=dossiers&filtre=sans-contrat"),
        item("conges", `${some(hr.congesEnAttente, "demande de congé", "demandes de congé")} à accepter ou refuser`, hr.congesEnAttente, "Personnel", "warn", "vue=dossiers"),
        item("contrats-expirant", `${some(hr.contratsExpirant.length, "contrat")} qui ${hr.contratsExpirant.length > 1 ? "finissent" : "finit"} dans les 30 jours`, hr.contratsExpirant.length, "Personnel", "warn", "vue=dossiers&filtre=a-regler"),
      ];
    },
  },
  {
    areas: ["payroll", "payroll-approval"],
    load: async (user, read) => {
      const periods = await read<PayPeriod[]>("/paie/periodes", { skipCache: true });
      const month = (period: { annee: number; mois: number }) => new Intl.DateTimeFormat("fr-FR", { month: "long" }).format(new Date(period.annee, period.mois - 1, 1));
      const of = (name: string) => (/^[aeiouéèy]/.test(name) ? `d'${name}` : `de ${name}`);
      const [ready, open] = [periods.filter((period) => period.statut === "VALIDEE"), periods.filter((period) => period.statut === "OUVERTE" && period.prepareParId !== user.id)];
      // À partir du 25, la paie du mois est à préparer, dans une école qui s'en sert déjà.
      const now = new Date();
      const current = { annee: now.getFullYear(), mois: now.getMonth() + 1 };
      const due = now.getDate() >= 25 && periods.length > 0 && !periods.some((period) => period.annee === current.annee && period.mois === current.mois);
      return [
        item("paie-a-verser", `La paie ${of(month(ready[0] ?? current))} est validée : l'argent est à verser`, ready.length, "Paie", "alert", "vue=periodes"),
        item("paie-a-valider", `La paie ${of(month(open[0] ?? current))} attend votre accord`, open.length, "Paie", "warn", "vue=periodes"),
        item("paie-a-preparer", `La paie ${of(month(current))} est à préparer`, due ? 1 : 0, "Paie", "warn", "vue=periodes"),
      ];
    },
  },
  {
    areas: [],
    load: async (_, read) => {
      const mine = await read<MyEvaluations>("/mon-evaluation", { skipCache: true });
      const due = mine.evaluations.find((evaluation) => evaluation.campagne.etat === "EN_COURS" && !evaluation.employeLe);
      return [item("mon-evaluation", `Votre évaluation : donnez vos notes avant le ${due ? dayWords(due.campagne.dateFin) : ""}`, due ? 1 : 0, "Mon évaluation", "warn")];
    },
  },
  {
    areas: ["evaluations"],
    load: async (_, read) => {
      const counter = await read<{ aNoter: number }>("/evaluations-personnel/compteur", { skipCache: true });
      return [item("evaluations", `${some(counter.aNoter, "employé attend", "employés attendent")} votre note`, counter.aNoter, "Évaluation du personnel", "warn")];
    },
  },
  {
    areas: ["tuition-settings"],
    load: async (_, read) => {
      const pending = await read<unknown[]>("/frais-scolarite/bourses/a-confirmer", { skipCache: true });
      return [item("bourses-a-confirmer", `${some(pending.length, "bourse")} à garder ou à retirer : moyenne trop basse`, pending.length, "Frais de scolarité", "warn", "vue=confirmer")];
    },
  },
  {
    areas: ["accounting"],
    load: async (_, read) => {
      const journal = await read<{ meta: { total: number } }>("/comptabilite/journal?page=1&limit=1&statut=BROUILLON", { skipCache: true });
      return [item("ecritures-brouillon", `${some(journal.meta.total, "écriture comptable", "écritures comptables")} à valider`, journal.meta.total, "Comptabilité", "info", "vue=journal&etat=a-valider")];
    },
  },
];

// Une tâche n'est proposée qu'à ceux qui peuvent la faire.
const EDIT_AREA: Partial<Record<string, AccessArea[]>> = {
  "depenses-a-valider": ["expense-approval", "expense-final-approval"],
  "depenses-a-executer": ["expense-payment"],
  "paiements-a-affecter": ["payments"],
  "encaissements-a-valider": ["payment-validation"],
  "cours-a-emarger": ["teaching"],
  "notes-a-valider": ["deliberations"],
  "fiches-anonymat": ["deliberations"],
  "notes-manquantes": ["grades", "deliberations"],
  "inscrits-sans-classe": ["academics", "enrollments"],
  "paie-a-valider": ["payroll-approval"],
  "paie-a-preparer": ["payroll"],
  "paie-a-verser": ["payroll"],
  "ecritures-brouillon": ["accounting"],
  conges: ["hr"],
  evaluations: ["evaluations"],
  "bourses-a-confirmer": ["tuition-settings"],
};
const ORDER: Record<WorkItem["tone"], number> = { alert: 0, warn: 1, info: 2 };

/**
 * Ce qui attend l'utilisateur, le plus urgent d'abord. Relu après chaque enregistrement
 * (« saved ») ; en passant d'un écran à l'autre, seulement si quelque chose a changé ou s'il date un peu.
 */
export function useWork(user: User | null, saved: string | number, view: ViewName) {
  const [work, setWork] = useState<Work | null>(null);
  const runs = useRef({ user: "", started: 0, shown: 0, saved: "" as string | number, at: 0 });
  const userKey = user ? `${user.id}:${user.role}:${(user.permissions ?? []).join(",")}` : "";
  useEffect(() => {
    if (!user) return;
    if (runs.current.user !== userKey) runs.current = { user: userKey, started: 0, shown: 0, saved: "", at: 0 };
    const mine = runs.current;
    const home = view === "Vue d'ensemble";
    if (mine.saved === saved && lastWriteAt() < mine.at && Date.now() - mine.at < (home ? 10_000 : 60_000)) return;
    Object.assign(mine, { saved, at: Date.now() });
    const turn = ++mine.started;
    const sources = SOURCES.filter((source) => !source.areas.length || source.areas.some((area) => hasAccess(user, area)));
    // Une rubrique injoignable (hors ligne, session expirée) est comptée à part :
    // on n'affirme jamais « tout est à jour » sans l'avoir vérifié.
    void Promise.all(sources.map((source) => source.load(user, home ? apiFetch : readBehind).catch(() => null))).then((groups) => {
      // Changer d'écran ne jette pas une réponse en route : seule une plus récente la remplace.
      if (runs.current !== mine || turn < mine.shown) return;
      mine.shown = turn;
      const items = groups.flatMap((group) => group ?? []).filter((entry) => {
        const needed = EDIT_AREA[entry.key];
        return entry.count > 0 && (!needed || needed.some((area) => hasAccess(user, area, "edit")));
      });
      setWork({ items: items.sort((first, second) => ORDER[first.tone] - ORDER[second.tone]), unchecked: groups.filter((group) => group === null).length });
    });
    // L'identité et les droits suffisent : l'objet utilisateur est recréé à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userKey, saved, view]);
  return work;
}
