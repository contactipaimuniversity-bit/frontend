import { askConfirm, askReason, toast } from "@/components/feedback";
import { messageOf, send } from "@/components/ui-kit";
import { apiFetch } from "@/lib/api";
import { isOffline } from "@/lib/connectivity";
import { ApplicationFinance, Person, formatMoney } from "@/lib/types";

// Ne pas faire payer sa demande de bourse à une personne : on écrit pourquoi, et
// on peut revenir en arrière. Ce qui est déjà payé reste payé.

export const WHY_FREE = "Par exemple : enfant du personnel";

type Fee = ApplicationFinance["obligations"][number];

/** Sans internet, on le dit avant de faire écrire la raison. */
const online = () => {
  if (isOffline()) toast("Il faut internet pour faire cela.", "error");
  return !isOffline();
};

async function done(work: () => Promise<unknown>, message: string) {
  try {
    await work();
    toast(message);
    return true;
  } catch (failure) {
    toast(messageOf(failure), "error");
    return false;
  }
}

/** Rend gratuit un frais, ou tous ceux de la demande. Répond vrai quand c'est fait. */
export async function makeFree(person: Person, applicationId: string, { feeId, left, paid = 0 }: { feeId?: string; left: number; paid?: number }) {
  if (!online()) return false;
  const motif = await askReason({
    title: `Rendre gratuit pour ${person.prenom}\u00a0?`,
    message: `Les ${formatMoney(left)} qui restent à payer ne lui seront plus demandés.${paid > 0 ? ` Les ${formatMoney(paid)} déjà payés restent payés.` : ""}`,
    confirmLabel: "Rendre gratuit",
    reason: { label: "Pourquoi ?", minLength: 3, placeholder: WHY_FREE },
  });
  if (!motif) return false;
  return done(async () => {
    const fees = feeId ? [feeId] : (await apiFetch<ApplicationFinance>(`/demandes-bourse/${applicationId}/finance`)).obligations.filter((item) => Number(item.resteAPayer) > 0).map((item) => item.id);
    for (const elementDossierId of fees) await send(`/demandes-bourse/${applicationId}/exceptions`, "POST", { elementDossierId, motif }, true);
  }, `C'est gratuit pour ${person.prenom} : rien à payer pour sa demande de bourse.`);
}

/** Redemande un frais qui avait été rendu gratuit. Répond vrai quand c'est fait. */
export async function askAgain(person: Person, applicationId: string, { exception, montantPaye }: Fee) {
  if (!exception || !online()) return false;
  const agreed = await askConfirm({
    title: "Remettre ces frais à payer\u00a0?",
    message: `${person.prenom} devra de nouveau ${formatMoney(exception.montantInitial - Number(montantPaye))} pour sa demande de bourse.`,
    confirmLabel: "Remettre à payer",
  });
  return agreed && done(() => send(`/demandes-bourse/${applicationId}/exceptions/${exception.id}`, "DELETE", undefined, true), "Ces frais sont de nouveau à payer.");
}
