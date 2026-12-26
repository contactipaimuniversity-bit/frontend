"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { BudgetLine, BudgetLineModal, BudgetYearModal, CategoryModal } from "@/components/budget-windows";
import { LoadingBlock, PageActions, useKept, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { budgetYearName, either, nextBudgetYear, yearAt } from "@/lib/expenses";
import { dayText, localDay } from "@/lib/periods";
import { BudgetReport, User, formatMoney } from "@/lib/types";

// Le budget : ce qu'il reste pour chaque catégorie. On touche une ligne pour
// voir où est passé l'argent et changer le montant prévu.

const SOON = 60 * 24 * 3600 * 1000;

export function BudgetPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const manages = hasAccess(user, "finance-settings", "edit");
  const [yearId, setYearId] = useKept("budget-annee", "");
  const report = useLoad<BudgetReport>(`/finances/budget${yearId ? `?exerciceId=${yearId}` : ""}`, refreshSignal);
  const [open, setOpen] = useState<BudgetLine | "categorie" | "annee" | null>(null);
  const [opened] = useState(() => Date.now());
  const data = report.data;
  if (!data) return <div className="content-scroll">{report.error ? <p className="notice warn">{report.error}</p> : <LoadingBlock lines={8} />}</div>;

  const year = data.exercice;
  const running = yearAt(data.exercices);
  const last = [...data.exercices].sort((a, b) => b.dateFin.localeCompare(a.dateFin))[0];
  const next = nextBudgetYear(data.exercices);
  const nextName = budgetYearName(next.dateDebut, next.dateFin);
  const ending = Boolean(running && last?.id === running.id && new Date(running.dateFin).getTime() - opened < SOON);
  const planned = Number(data.totaux?.budget ?? 0);
  const left = Number(data.totaux?.disponible ?? 0);
  // Sans montant ni dépense, une catégorie n'apprend rien : elle attend derrière un clic.
  const used = data.lignes.filter((line) => Number(line.budget) > 0 || Number(line.disponible) < 0);
  const empty = data.lignes.filter((line) => !used.includes(line));
  const lines = (items: BudgetLine[]) => (
    <ul className="budget-lines">
      {items.map((line) => {
        const rest = Number(line.disponible);
        const foreseen = Number(line.budget) > 0;
        const share = foreseen ? Math.min(100, Math.max(0, line.taux ?? 0)) : 0;
        return (
          <li key={line.categorieId}>
            <button type="button" onClick={() => setOpen(line)}>
              <strong>{line.categorie}</strong>
              <i aria-hidden="true" data-over={(foreseen && rest < 0) || undefined}><i style={{ width: `${share}%` }} /></i>
              <span>{!foreseen ? (rest < 0 ? <><b>{formatMoney(-rest)}</b> dépensés, rien de prévu</> : "Rien de prévu") : rest < 0 ? <b className="tone-bad">Dépassé de {formatMoney(-rest)}</b> : <><b>{formatMoney(rest)}</b> sur {formatMoney(line.budget)}</>}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="content-scroll">
      <PageActions>{manages && year && !year.cloture && <button type="button" className="secondary-button" onClick={() => setOpen("categorie")}><Plus size={18} aria-hidden="true" /> Ajouter une catégorie</button>}</PageActions>
      {data.exercices.length > 1 && (
        <div className="list-tools">
          <select aria-label="Année de budget" value={year?.id ?? ""} onChange={(event) => setYearId(event.target.value)}>
            {data.exercices.map((item) => <option key={item.id} value={item.id}>Budget {item.libelle}{item.cloture ? ", terminé" : ""}</option>)}
          </select>
        </div>
      )}
      {(!running || ending) && (manages ? (
        <section className="big-action">
          <div>
            <h2>{running ? `Le budget ${running.libelle} finit le ${dayText(localDay(running.dateFin), { day: "numeric", month: "long" })}` : "Aucune année de budget n'est ouverte"}</h2>
            <p>{running ? "Ouvrez l'année suivante pour que les demandes continuent." : "Sans elle, personne ne peut envoyer de demande de dépense."}</p>
          </div>
          <button type="button" className="primary-button" onClick={() => setOpen("annee")}>Ouvrir {nextName}</button>
        </section>
      ) : !running && <p className="notice warn"><span>Aucune année de budget n&apos;est ouverte.{data.gestionnaires.length ? ` Demandez à ${either(data.gestionnaires)} de l'ouvrir.` : ""}</span></p>)}
      {year && (
        <>
          {planned > 0
            ? <p className="big-money">{left < 0 ? <>Budget {year.libelle} dépassé de <strong className="tone-bad">{formatMoney(-left)}</strong></> : <>Il reste <strong>{formatMoney(left)}</strong> sur {formatMoney(planned)} pour {year.libelle}</>}</p>
            : <p className="notice"><span>Rien n&apos;est encore prévu pour {year.libelle}.{manages ? " Touchez une catégorie pour écrire son montant." : ""}</span></p>}
          {used.length > 0 && lines(used)}
          {empty.length > 0 && (used.length ? <details className="sheet-more"><summary>Catégories sans montant ({empty.length})</summary>{lines(empty)}</details> : lines(empty))}
        </>
      )}
      {open === "annee" && <BudgetYearModal known={data.exercices} onClose={() => setOpen(null)} onSaved={report.reload} />}
      {open === "categorie" && <CategoryModal year={year} onClose={() => setOpen(null)} onSaved={report.reload} />}
      {open && typeof open === "object" && year && <BudgetLineModal line={open} year={year} canEdit={manages} onClose={() => setOpen(null)} onSaved={report.reload} />}
    </div>
  );
}
