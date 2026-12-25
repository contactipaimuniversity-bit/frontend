"use client";

import { useState } from "react";
import { CardAnswer, CardReader, LastCards, Passage } from "@/components/card-reader";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { PhotoFrame } from "@/components/student-photo";
import { MissingCardsModal, printCards } from "@/components/student-windows";
import { Facts, messageOf, send, useAction } from "@/components/ui-kit";
import { canOpenSheet, hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { MissingCard } from "@/lib/cards";
import { navigateTo, pathForPerson } from "@/lib/routes";
import { User, formatDate, formatMoney, fullName } from "@/lib/types";
import { de } from "@/lib/words";

type Verdict = "VALIDE" | "DESACTIVEE" | "EXPIREE" | "INSCRIPTION_ABANDONNEE";
type ScanResult = {
  verdict: Verdict;
  carte: { id: string; creeLe: string; valableJusquau: string; desactiveeLe?: string | null; motifDesactivation?: string | null };
  personne: { id: string; nom: string; prenom: string; matricule: string | null; sexe?: string | null; dateNaissance?: string | null; photoUrl?: string | null };
  inscription: { id: string; statut: string; anneeScolaire: string; niveau: string; filiere: string; classe: string | null };
  resteDu: number;
  absencesNonJustifiees: number;
};
type Entry = { at: string; code: string; result?: ScanResult; error?: string };

const VERDICTS: Record<Verdict, { title: string; text: string }> = {
  VALIDE: { title: "Cette carte est bonne", text: "Vérifiez que la photo est bien celle de la personne." },
  DESACTIVEE: { title: "Cette carte ne marche plus", text: "Elle a été déclarée perdue, volée ou remplacée. Gardez-la." },
  EXPIREE: { title: "Cette carte est d'une année passée", text: "Il faut lui faire une nouvelle carte." },
  INSCRIPTION_ABANDONNEE: { title: "Cette personne a quitté l'école", text: "Son inscription est arrêtée. Gardez la carte." },
};

// Seules les cartes d'étudiant de l'école sont retenues par la caméra.
const cardCode = (raw: string) => raw.trim().toUpperCase().match(/IPAIM:C1:[A-Z2-7]{24}/)?.[0] ?? null;
const isGood = (entry: Entry) => entry.result?.verdict === "VALIDE";

// À l'entrée : on passe la carte d'un étudiant, l'écran répond en grand, oui ou non.
export function CardCheckPage({ user }: { user: User | null }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState<MissingCard[]>([]);
  const action = useAction();
  const canManage = hasAccess(user, "enrollments", "edit") || hasAccess(user, "academics", "edit");
  const check = async (raw: string) => {
    setBusy(true);
    action.setError("");
    const entry: Entry = { at: new Date().toISOString(), code: raw.trim() };
    try {
      const code = cardCode(raw);
      if (!code) throw new Error("Ce n'est pas la carte d'un étudiant de l'école.");
      entry.result = await apiFetch<ScanResult>(`/cartes/scan?code=${encodeURIComponent(code)}`, { skipCache: true });
    } catch (failure) {
      entry.error = messageOf(failure, "La carte n'a pas pu être lue.");
    }
    setEntries((list) => [entry, ...list].slice(0, 20));
    setBusy(false);
  };
  const [current, ...before] = entries;
  const result = current?.result;
  const block = async (card: ScanResult) => {
    const motif = await askReason({ title: `Bloquer la carte ${de(fullName(card.personne))} ?`, message: "Elle ne passera plus à l'entrée. Vous pourrez lui en faire une nouvelle.", confirmLabel: "Bloquer la carte", danger: true, reason: { label: "Pourquoi ?", minLength: 3, placeholder: "Perdue, volée, abîmée…" } });
    if (motif) void action.run(async () => { await send(`/cartes/${card.carte.id}/desactivation`, "POST", { motif }, true); toast("Carte bloquée."); await check(current.code); });
  };
  const renew = async (card: ScanResult) => {
    if (await askConfirm({ title: `Faire une nouvelle carte ${de(fullName(card.personne))} ?`, message: "Son ancienne carte ne marchera plus.", confirmLabel: "Imprimer la carte" })) void action.run(async () => setMissing(await printCards([{ inscriptionId: card.inscription.id }], fullName(card.personne), true)));
  };
  return (
    <div className="content-scroll card-page">
      {!current && <p className="quiet-note">L&apos;écran dira tout de suite si la carte est bonne. Pas de lecteur de cartes ? Utilisez la caméra.</p>}
      <CardReader label="Passez la carte de l'étudiant" extract={cardCode} busy={busy} last={current?.at} onCode={(raw) => void check(raw)} />
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {current && !result && <CardAnswer good={false} title="Carte non reconnue" text={current.error} />}
      {result && (
        <CardAnswer good={result.verdict === "VALIDE"} title={VERDICTS[result.verdict].title} text={VERDICTS[result.verdict].text} face={<PhotoFrame owner={result.personne} alt={`Photo ${de(fullName(result.personne))}`} />}>
          <h3>{fullName(result.personne)}</h3>
          <Facts items={[
            ["Classe", result.inscription.classe ?? `${result.inscription.filiere}, ${result.inscription.niveau}`],
            ["Matricule", result.personne.matricule],
            ["Scolarité", result.resteDu > 0 ? <span className="tone-bad" key="reste">Reste à payer {formatMoney(result.resteDu)}</span> : "Tout est payé"],
            ["Absences non excusées", result.absencesNonJustifiees || null],
            ["Carte", result.verdict === "DESACTIVEE" ? `Bloquée${result.carte.motifDesactivation ? ` : ${result.carte.motifDesactivation}` : ""}` : `Bonne jusqu'au ${formatDate(result.carte.valableJusquau)}`],
          ]} />
          <div className="sheet-links">
            {canOpenSheet(user) && <button type="button" className="secondary-button" onClick={() => navigateTo(pathForPerson(result.personne.id))}>Ouvrir sa fiche</button>}
            {canManage && ["DESACTIVEE", "EXPIREE"].includes(result.verdict) && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void renew(result)}>Faire une nouvelle carte</button>}
            {canManage && result.verdict === "VALIDE" && <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void block(result)}>Bloquer cette carte</button>}
          </div>
        </CardAnswer>
      )}
      <LastCards passages={before.map((entry): Passage => ({ at: entry.at, good: isGood(entry), text: entry.result ? `${fullName(entry.result.personne)} : ${entry.result.verdict === "VALIDE" ? "carte bonne" : "carte refusée"}` : entry.error ?? "" }))} />
      {missing.length > 0 && <MissingCardsModal missing={missing} onOpen={() => navigateTo(result ? pathForPerson(result.personne.id) : "/academique/etudiants")} onClose={() => setMissing([])} />}
    </div>
  );
}
