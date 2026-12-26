"use client";

import { ReactNode, useState } from "react";
import { toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, LoadingBlock, Modal, messageOf, send, useAction, useLoad } from "@/components/ui-kit";
import { API_URL } from "@/lib/offline";
import { dayText, localDay } from "@/lib/periods";
import { sessionToken } from "@/lib/session-store";
import { hourText } from "@/lib/words";
import { Remark } from "@/lib/students";

// Les copies de sécurité : tout ce que l'école a écrit, gardé chaque jour. Une
// phrase dit si tout va bien ; un bouton en fait une tout de suite.

type Backup = {
  id: string;
  fichier: string;
  taille: number;
  lignes: number;
  declenchement: string;
  statut: string;
  erreur?: string | null;
  dateTest?: string | null;
  resultatTest?: string | null;
  creeParNom: string;
  date: string;
  disponible: boolean;
  copieExterneLe?: string | null;
  copieExterneErreur?: string | null;
};
type Backups = {
  reglages: { dossier: string; automatique: boolean; heure: number; retention: number; copieExterne: boolean };
  derniereReussie: string | null;
  enRetard: boolean;
  sauvegardes: Backup[];
};

const size = (bytes: number) => (bytes > 1_048_576 ? `${(bytes / 1_048_576).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`);
const good = (backup: Backup) => Boolean(backup.resultatTest?.startsWith("Restauration réussie"));

function when(value: string) {
  const day = localDay(value);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const name = day === localDay() ? "aujourd'hui" : day === localDay(yesterday) ? "hier" : `le ${dayText(day)}`;
  return `${name} à ${hourText(value)}`;
}
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** Le fichier contient toutes les données : il ne se télécharge qu'avec la session ouverte. */
async function download(backup: Backup) {
  const response = await fetch(`${API_URL}/sauvegardes/${backup.id}/fichier`, { headers: { Authorization: `Bearer ${sessionToken() ?? ""}` } });
  if (!response.ok) throw new Error(messageOf(await response.json().catch(() => null), "La copie n'a pas pu être téléchargée."));
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = backup.fichier;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function BackupsPage({ refreshSignal }: { refreshSignal: number }) {
  const backups = useLoad<Backups>("/sauvegardes", refreshSignal);
  const [open, setOpen] = useState<Backup | null>(null);
  const action = useAction();
  const data = backups.data;
  const last = data?.sauvegardes.find((backup) => backup.disponible);
  const create = () => void action.run(async () => {
    await send("/sauvegardes", "POST", undefined, true);
    toast("La copie est faite.");
    backups.reload();
  });
  if (!data) return <div className="content-scroll">{backups.error ? <p className="notice warn">{backups.error}</p> : <LoadingBlock lines={8} />}</div>;
  return (
    <div className="content-scroll">
      <div className={`big-action${data.enRetard ? " late" : ""}`}>
        <div>
          <h2>{data.enRetard ? "Il faut faire une copie" : "Tout est gardé"}</h2>
          <p>
            {data.derniereReussie ? `Dernière copie ${when(data.derniereReussie)}.` : "Aucune copie n'a encore été faite."}
            {data.reglages.automatique && !data.enRetard ? " Le système en fait une chaque jour." : ""}
          </p>
        </div>
        <button type="button" className="primary-button" disabled={action.busy} onClick={create}>{action.busy ? "Copie en cours…" : "Faire une copie maintenant"}</button>
      </div>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {!data.reglages.copieExterne && last && (
        <p className="notice">
          <span>Ces copies sont sur le même serveur que le logiciel. Gardez-en une aussi sur une clé USB, au cas où le serveur tomberait en panne.</span>
          <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void action.run(() => download(last))}>Télécharger la dernière</button>
        </p>
      )}
      <ListRows onOpen={setOpen} faces={false} step={15} empty={<p>Aucune copie pour l&apos;instant.</p>}
        items={data.sauvegardes.map((backup): ListItem<Backup> => {
          const marks: Remark[] = backup.statut !== "REUSSIE" ? [{ text: "Pas réussie", tone: "bad" }]
            : backup.dateTest && !good(backup) ? [{ text: "Abîmée", tone: "bad" }]
              : good(backup) ? [{ text: "Vérifiée", tone: "ok" }]
                : !backup.disponible ? [{ text: "Remplacée", tone: "off" }] : [];
          return {
            key: backup.id,
            name: capital(when(backup.date)),
            detail: backup.declenchement === "AUTO" ? "Faite par le système" : `Faite par ${backup.creeParNom}`,
            marks,
            amount: backup.statut === "REUSSIE" ? size(backup.taille) : "",
            row: backup,
          };
        })} />
      <details className="sheet-more">
        <summary>Pour l&apos;informaticien</summary>
        <Facts items={[
          ["Dossier sur le serveur", <code key="dossier" className="code-text">{data.reglages.dossier}</code>],
          ["Copie automatique", data.reglages.automatique ? `Chaque jour après ${data.reglages.heure} h, les ${data.reglages.retention} dernières sont gardées` : "Arrêtée"],
          ["Copie hors du serveur", data.reglages.copieExterne ? "Active, chiffrée" : "Pas réglée : il faut BACKUP_ENCRYPTION_KEY sur le serveur"],
        ]} />
        <p className="quiet-note">Pour tout remettre après une panne : préparez une base vide avec les migrations, puis lancez sur le serveur la commande ci-dessous. Elle vérifie ensuite chaque table.</p>
        <p><code className="code-text">npm run sauvegarde:restaurer -- chemin/du/fichier.sauvegarde.gz --confirmer --ecraser</code></p>
        <p className="quiet-note">Une copie gardée hors du serveur se déchiffre d&apos;abord, avec la même phrase secrète.</p>
        <p><code className="code-text">npm run sauvegarde:dechiffrer -- fichier.sauvegarde.gz.chiffre</code></p>
      </details>
      {open && <BackupWindow backup={data.sauvegardes.find((item) => item.id === open.id) ?? open} elsewhere={data.reglages.copieExterne} onChanged={backups.reload} onClose={() => setOpen(null)} />}
    </div>
  );
}

function BackupWindow({ backup, elsewhere, onChanged, onClose }: { backup: Backup; elsewhere: boolean; onChanged: () => void; onClose: () => void }) {
  const [doing, setDoing] = useState("");
  const action = useAction();
  const start = (label: string, work: () => Promise<void>) => {
    setDoing(label);
    void action.run(work).finally(() => setDoing(""));
  };
  const check = () => start("verifier", async () => {
    const result = await send<{ reussi: boolean }>(`/sauvegardes/${backup.id}/test`, "POST", undefined, true);
    if (result.reussi) toast("La copie est bonne : toutes les données y sont.");
    onChanged();
  });
  const facts: Array<[string, ReactNode]> = [
    ["Faite", `${when(backup.date)}, par ${backup.declenchement === "AUTO" ? "le système" : backup.creeParNom}`],
    ...(backup.statut === "REUSSIE" ? [["Taille", size(backup.taille)] as [string, ReactNode]] : []),
    ...(backup.dateTest ? [["Vérifiée", `${good(backup) ? "Elle est bonne" : "Elle n'est pas bonne"}, ${when(backup.dateTest)}`] as [string, ReactNode]] : []),
    ...(backup.copieExterneLe ? [["Gardée ailleurs", capital(when(backup.copieExterneLe))] as [string, ReactNode]] : []),
  ];
  return (
    <Modal title="Copie de sécurité" onClose={onClose}>
      {backup.statut !== "REUSSIE" && <p className="notice warn"><span>Cette copie n&apos;a pas réussi. {backup.erreur}</span></p>}
      {backup.dateTest && !good(backup) && <p className="notice warn"><span>Cette copie est abîmée, ne comptez pas dessus. Faites-en une autre. {backup.resultatTest}</span></p>}
      {backup.statut === "REUSSIE" && !backup.disponible && <p className="notice"><span>Ce fichier n&apos;est plus sur le serveur : des copies plus récentes l&apos;ont remplacé.</span></p>}
      <Facts items={facts} />
      {backup.disponible && (
        <p className="sheet-links">
          <button type="button" className="link-button" disabled={action.busy} onClick={check}>{doing === "verifier" ? "Vérification en cours, une minute…" : "Vérifier qu'elle est bonne"}</button>
          {elsewhere && !backup.copieExterneLe && <button type="button" className="link-button" disabled={action.busy} onClick={() => start("envoyer", async () => {
            await send(`/sauvegardes/${backup.id}/copie-externe`, "POST", undefined, true);
            toast("La copie est aussi gardée hors du serveur.");
            onChanged();
          })}>{doing === "envoyer" ? "Envoi en cours…" : "La garder aussi hors du serveur"}</button>}
        </p>
      )}
      {backup.copieExterneErreur && !backup.copieExterneLe && <p className="quiet-note">Elle n&apos;a pas pu être gardée hors du serveur : {backup.copieExterneErreur}</p>}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <div className="form-actions">
        <button type="button" className={backup.disponible ? "secondary-button" : "primary-button compact"} onClick={onClose}>Fermer</button>
        {backup.disponible && <button type="button" className="primary-button compact" disabled={action.busy} onClick={() => start("telecharger", () => download(backup))}>{doing === "telecharger" ? "Un instant…" : "Télécharger"}</button>}
      </div>
    </Modal>
  );
}
