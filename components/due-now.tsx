import { Due } from "@/lib/dues";
import { formatMoney } from "@/lib/types";

/** Tout ce qui reste sur cette ligne est déjà en retard : son montant s'écrit en rouge. */
export const wholeLate = (due: Due) => due.retard && !due.maintenant;

/** Sous le reste de l'année, ce qu'il faut payer maintenant : en rouge si c'est en retard. */
export function DueNow({ due }: { due: Due }) {
  if (!due.maintenant) return null;
  return <small className={due.retard ? "tone-bad" : undefined}>{due.maintenant.label} : {formatMoney(due.maintenant.montant)}</small>;
}
