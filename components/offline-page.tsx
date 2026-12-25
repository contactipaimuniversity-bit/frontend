"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { ValuesList } from "@/components/audit-values";
import { askConfirm, toast } from "@/components/feedback";
import { useOfflineQueue } from "@/components/offline-sync";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, Modal, messageOf } from "@/components/ui-kit";
import { canOpenSheet } from "@/lib/access";
import { downloadOfflineReferenceData, resetOfflineDownload } from "@/lib/api";
import { OfflineOperation, clearCachedResponses, dismissDuplicateNotice, exportOfflineQueue, importOfflineQueue, isQueuedUpload, namesOfWaiting, removeOfflineOperation } from "@/lib/offline";
import { dayText, localDay } from "@/lib/periods";
import { navigateTo, pathForPerson } from "@/lib/routes";
import { User, formatMoney } from "@/lib/types";
import { hourText, phoneText } from "@/lib/words";

// Le travail sans internet : ce qui attend sur cet appareil, et rien d'autre.
// Tout part tout seul ; on ne vient ici que si quelque chose a été refusé.

const NEW: Record<string, string> = {
  "/personnes": "Nouvelle personne",
  "/demandes-bourse": "Demande de bourse",
  "/inscriptions": "Inscription",
  "/prospects": "Personne intéressée",
  "/paiements": "Paiement reçu",
  "/candidatures-personnel": "Candidature",
  "/scolarite/seances": "Cours et appel",
  "/depenses": "Demande de dépense",
};
const CHANGED: Record<string, string> = {
  personnes: "Fiche corrigée",
  "demandes-bourse": "Demande de bourse corrigée",
  inscriptions: "Inscription corrigée",
  paiements: "Paiement corrigé",
  prospects: "Personne intéressée corrigée",
  depenses: "Demande de dépense corrigée",
  "candidatures-personnel": "Candidature corrigée",
};

function nameOf(operation: OfflineOperation) {
  const { path, method } = operation;
  if (/^\/prospects\/[^/]+\/relances$/.test(path)) return "Appel noté";
  if (path.endsWith("/photo")) return "Photo";
  if (/^\/depenses\/[^/]+\/pieces$/.test(path)) return "Papier joint à une dépense";
  if (/^\/depenses\/[^/]+\/soumettre$/.test(path)) return "Dépense à faire accepter";
  if (method === "PUT") return "Notes";
  if (method === "PATCH") return CHANGED[path.split("/")[1]] ?? "Correction";
  return NEW[path] ?? "Enregistrement";
}

const moment = (value: number) => {
  const day = localDay(new Date(value));
  return `${day === localDay() ? "Aujourd'hui" : dayText(day, { day: "numeric", month: "long" })} à ${hourText(value)}`;
};
const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;
const valuesOf = (operation: OfflineOperation) => (isQueuedUpload(operation.body) ? operation.body.fields : operation.body);
const amountOf = (operation: OfflineOperation) => {
  const amount = Number((operation.body as { montant?: unknown } | null)?.montant);
  return operation.path === "/paiements" && amount ? formatMoney(amount) : "";
};

export function OfflinePage({ user, needsOnlineAuthentication, onReconnect }: { user: User | null; needsOnlineAuthentication: boolean; onReconnect: () => void }) {
  const { online, syncing, operations, otherUsersCount, downloadedAt, duplicates, retry, refresh } = useOfflineQueue(false);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [open, setOpen] = useState<OfflineOperation | null>(null);
  const [downloading, setDownloading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const token = () => window.sessionStorage.getItem("ipaim-token");
  const refused = operations.filter((operation) => operation.error).length;
  const waiting = operations.length;
  useEffect(() => {
    let active = true;
    void namesOfWaiting(operations).then((found) => { if (active) setNames(found); }).catch(() => undefined);
    return () => { active = false; };
  }, [operations]);

  const remove = async (operation: OfflineOperation) => {
    const about = names.get(operation.id);
    if (!(await askConfirm({ title: "Ne pas l'envoyer ?", message: `« ${nameOf(operation)}${about ? `, ${about}` : ""} » sera effacé de cet appareil. L'école ne l'aura jamais.`, confirmLabel: "Effacer", danger: true }))) return;
    await removeOfflineOperation(operation.id);
    setOpen(null);
    await refresh();
  };
  const keepCopy = async () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(await exportOfflineQueue(token()), null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `ipaim-a-envoyer-${localDay()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast("La copie est dans vos téléchargements. Gardez-la jusqu'à ce que tout soit parti.", "info");
  };
  const takeBack = async (chosen: File | undefined) => {
    if (!chosen) return;
    try {
      const count = await importOfflineQueue(JSON.parse(await chosen.text()), token());
      toast(count ? `${plural(count, "enregistrement attend", "enregistrements attendent")} de nouveau.` : "Tout ce qui est dans ce fichier est déjà là.", "info");
      await refresh();
    } catch (failure) {
      toast(failure instanceof SyntaxError ? "Ce fichier n'est pas une copie de ce logiciel." : messageOf(failure, "Ce fichier ne se lit pas."), "error");
    } finally {
      if (file.current) file.current.value = "";
    }
  };
  const download = async () => {
    setDownloading(true);
    try {
      await downloadOfflineReferenceData("complet");
      await refresh();
      toast("Cet appareil est à jour. Vous pouvez travailler sans internet.");
    } finally {
      setDownloading(false);
    }
  };
  const forget = async () => {
    if (!(await askConfirm({ title: "Effacer les listes gardées ici ?", message: "Ce qui attend d'être envoyé reste. Les listes reviendront à la prochaine connexion.", confirmLabel: "Effacer", danger: true }))) return;
    await clearCachedResponses();
    resetOfflineDownload();
    await refresh();
    toast("Les listes sont effacées de cet appareil.", "info");
  };

  const [title, text] = needsOnlineAuthentication && online
    ? ["Internet est revenu", waiting ? `Entrez votre mot de passe pour envoyer ${plural(waiting, "enregistrement", "enregistrements")}.` : "Entrez votre mot de passe pour continuer."]
    : !online
      ? ["Pas d'internet en ce moment", waiting ? `Continuez à travailler. ${plural(waiting, "enregistrement partira", "enregistrements partiront")} tout seul${waiting > 1 ? "s" : ""} au retour de la connexion.` : "Continuez à travailler : tout partira tout seul au retour de la connexion."]
      : refused
        ? [`${plural(refused, "enregistrement n'a pas pu partir", "enregistrements n'ont pas pu partir")}`, "Touchez la ligne rouge pour voir pourquoi."]
        : waiting
          ? [`${plural(waiting, "enregistrement attend", "enregistrements attendent")} de partir`, "Cela se fait tout seul. Vous pouvez aussi l'envoyer tout de suite."]
          : ["Tout est envoyé", "Sans internet, vous pouvez continuer à inscrire, encaisser, noter et faire l'appel. Tout partira ensuite tout seul."];

  return (
    <div className="content-scroll">
      <div className="big-action">
        <div><h2>{title}</h2><p>{text}</p></div>
        {online && needsOnlineAuthentication ? <button type="button" className="primary-button" onClick={onReconnect}>Entrer mon mot de passe</button>
          : online && waiting > 0 && <button type="button" className="primary-button" disabled={syncing} onClick={() => void retry()}>{syncing ? "Envoi en cours…" : refused ? "Essayer encore" : "Envoyer maintenant"}</button>}
      </div>

      {duplicates.length > 0 && (
        <section className="list-group">
          <h2>Est-ce la même personne ? <b>{duplicates.length}</b></h2>
          <ul className="todo-cards">
            {duplicates.map((notice) => (
              <li key={notice.id} className="warn">
                <i aria-hidden="true" />
                <span>
                  <strong>{notice.prenom} {notice.nom}</strong>
                  <small>Ressemble à {notice.similaires.map((person) => [`${person.prenom} ${person.nom}`, phoneText(person.telephone), person.matricule].filter(Boolean).join(", ")).join(" ; ")}</small>
                </span>
                {canOpenSheet(user) && notice.similaires[0] && <button type="button" className="secondary-button" onClick={() => navigateTo(pathForPerson(notice.similaires[0].id))}>Voir sa fiche</button>}
                <button type="button" className="secondary-button" onClick={() => dismissDuplicateNotice(notice.id)}>Non, c&apos;est une autre</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {waiting > 0 && (
        <ListRows onOpen={setOpen} faces={false} empty={null} items={operations.map((operation): ListItem<OfflineOperation> => ({
          key: operation.id,
          name: nameOf(operation),
          detail: names.get(operation.id) ?? null,
          side: moment(operation.createdAt),
          marks: operation.error ? [{ text: "Pas parti", tone: "bad" }] : [],
          amount: amountOf(operation),
          row: operation,
        }))} />
      )}
      {otherUsersCount > 0 && <p className="quiet-note">{plural(otherUsersCount, "enregistrement d'un collègue attend", "enregistrements de collègues attendent")} aussi sur cet appareil. {otherUsersCount > 1 ? "Ils partiront" : "Il partira"} quand ce collègue se connectera ici.</p>}

      <details className="sheet-more">
        <summary>Plus de choix</summary>
        <ul className="menu-lines">
          {online && !needsOnlineAuthentication && <li><button type="button" disabled={downloading} onClick={() => void download()}><strong>{downloading ? "Un instant…" : "Préparer cet appareil avant une coupure"}</strong><small>{downloadedAt ? `Les listes de l'école sont gardées ici. Dernière mise à jour : ${moment(downloadedAt).toLowerCase()}.` : "Garde ici les listes de l'école."}</small></button></li>}
          {waiting > 0 && <li><button type="button" onClick={() => void keepCopy()}><strong>Garder une copie de ce qui attend</strong><small>Un fichier à mettre de côté si cet appareil risque de tomber en panne.</small></button></li>}
          <li><button type="button" onClick={() => file.current?.click()}><strong>Reprendre une copie</strong><small>Remet en attente ce qui est dans le fichier gardé.</small></button></li>
          <li><button type="button" onClick={() => void forget()}><strong>Effacer les listes gardées ici</strong><small>À faire si vous rendez ou prêtez cet appareil.</small></button></li>
        </ul>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(event) => void takeBack(event.target.files?.[0])} />
      </details>

      {open && (
        <Modal title={nameOf(open)} onClose={() => setOpen(null)}>
          {open.error && <p className="notice warn"><span>{open.error}</span></p>}
          <Facts items={[
            ...(names.get(open.id) ? [["Pour", names.get(open.id)] as [string, ReactNode]] : []),
            ...(amountOf(open) ? [["Montant", amountOf(open)] as [string, ReactNode]] : []),
            ["Écrit", moment(open.createdAt)],
          ]} />
          <ValuesList title="Ce qui a été écrit" values={valuesOf(open)} />
          <p className="sheet-links"><button type="button" className="link-button danger" onClick={() => void remove(open)}>Ne pas l&apos;envoyer</button></p>
          <div className="form-actions">
            <button type="button" className={online && !needsOnlineAuthentication ? "secondary-button" : "primary-button compact"} onClick={() => setOpen(null)}>Fermer</button>
            {online && !needsOnlineAuthentication && <button type="button" className="primary-button compact" disabled={syncing} onClick={() => void retry().then(() => setOpen(null))}>{syncing ? "Envoi en cours…" : "Envoyer maintenant"}</button>}
          </div>
        </Modal>
      )}
    </div>
  );
}
