import type { Fees } from "@/lib/student-api";

export type FeeLine = { id: string; libelle: string; montant: number; paye: number; reste: number; dateLimite?: string | null };

const total = (lines: FeeLine[], field: "montant" | "paye" | "reste") => lines.reduce((sum, line) => sum + line[field], 0);

/** Ce qui est à payer maintenant, ce qui vient plus tard et ce qui est déjà payé. La même règle qu'à la caisse. */
export function sortFees(fees: Fees) {
  const situation = fees.situation;
  const entry: FeeLine[] = situation ? [...(situation.fraisBourse ?? []), ...situation.fraisInscription] : [];
  const dated: FeeLine[] = situation ? [...situation.mensualites, ...situation.annexes] : [];
  const lines = [...entry, ...dated];
  const isLate = (line: FeeLine) => Boolean(line.dateLimite && new Date(line.dateLimite).getTime() < Date.now());
  const now = [...entry.filter((line) => line.reste > 0), ...dated.filter((line) => line.reste > 0 && isLate(line))];
  const later = dated.filter((line) => line.reste > 0 && !isLate(line));
  return {
    lines,
    now,
    later,
    done: lines.filter((line) => line.reste <= 0),
    due: total(now, "reste"),
    left: total(lines, "reste"),
    paid: total(lines, "paye"),
    total: total(lines, "montant"),
    /** Le prochain mois à payer, avec sa date. */
    next: later.find((line) => line.dateLimite) ?? null,
  };
}
