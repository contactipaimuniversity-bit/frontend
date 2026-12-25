"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { currentOfflineSession, DuplicateNotice, listDuplicateNotices, listOfflineOperations, OfflineOperation, syncOfflineQueue } from "@/lib/offline";
import { downloadOfflineReferenceData, lastOfflineDownload } from "@/lib/api";
import { checkServer, isOffline } from "@/lib/connectivity";

const RETRY_INTERVAL_MS = 60_000;

export function OfflineSync({ onOpenPage }: { onOpenPage: () => void }) {
  const { online, syncing, operations, localOnly } = useOfflineQueue();
  // Quand tout va bien, il n'y a rien à lire : la pastille ne se montre que s'il y a quelque chose à savoir.
  const waiting = operations.length;
  const label = localOnly && online
    ? "Reconnectez-vous"
    : !online
      ? waiting ? `Sans internet · ${waiting} à envoyer` : "Sans internet"
      : waiting
        ? syncing ? "Envoi en cours…" : `${waiting} à envoyer`
        : "";
  if (!label) return null;
  return (
    <button className={`sync-pill ${online ? "waiting" : "offline"}`} type="button" onClick={onOpenPage} aria-label={`${label}. Voir le détail.`}>
      <i aria-hidden="true" />
      {label}
    </button>
  );
}

/** Ce qui attend sur cet appareil, et l'envoi. */
export function useOfflineQueue(autoSync = true) {
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [operations, setOperations] = useState<OfflineOperation[]>([]);
  const [localOnly, setLocalOnly] = useState(false);
  const [otherUsersCount, setOtherUsersCount] = useState(0);
  const [downloadedAt, setDownloadedAt] = useState<number | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateNotice[]>([]);
  const syncPromiseRef = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    setOnline(!isOffline());
    setLocalOnly(Boolean(currentOfflineSession()) && !window.sessionStorage.getItem("ipaim-token"));
    setDownloadedAt(lastOfflineDownload());
    setDuplicates(listDuplicateNotices());
    const mine = await listOfflineOperations(window.sessionStorage.getItem("ipaim-token")).catch(() => []);
    setOperations(mine);
    setOtherUsersCount(Math.max(0, (await listOfflineOperations().catch(() => [])).length - mine.length));
  }, []);

  const retry = useCallback(async () => {
    const token = window.sessionStorage.getItem("ipaim-token");
    if (!token || isOffline()) return;
    if (syncPromiseRef.current) return syncPromiseRef.current;
    setSyncing(true);
    const syncPromise = syncOfflineQueue(token);
    syncPromiseRef.current = syncPromise;
    try {
      await syncPromise;
    } finally {
      syncPromiseRef.current = null;
      setSyncing(false);
      await refresh();
    }
  }, [refresh]);

  const syncAndDownload = useCallback(async () => {
    if (!autoSync) return;
    const pending = await listOfflineOperations(window.sessionStorage.getItem("ipaim-token")).catch(() => []);
    await retry();
    // Après un envoi, les copies locales des dossiers concernés sont à rafraîchir.
    await downloadOfflineReferenceData(pending.length > 0);
  }, [autoSync, retry]);

  useEffect(() => {
    const onOnline = () => {
      void refresh();
      void syncAndDownload();
    };
    const onChange = () => void refresh();
    const onSession = () => {
      void refresh();
      void syncAndDownload();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onChange);
    window.addEventListener("ipaim-offline-change", onChange);
    window.addEventListener("ipaim-connectivity", onChange);
    // Le serveur répond à nouveau (retour du courant) alors que le réseau n'avait pas bougé.
    window.addEventListener("ipaim-server-online", onOnline);
    window.addEventListener("ipaim-session", onSession);
    void Promise.resolve().then(refresh);
    void syncAndDownload();
    // Tant qu'il reste des enregistrements à envoyer, on réessaie sans attendre l'utilisateur.
    const retryTimer = autoSync
      ? window.setInterval(() => {
          void listOfflineOperations(window.sessionStorage.getItem("ipaim-token"))
            .then(async (pending) => {
              if (pending.length && (await checkServer())) await syncAndDownload();
            })
            .catch(() => undefined);
        }, RETRY_INTERVAL_MS)
      : undefined;
    return () => {
      window.clearInterval(retryTimer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onChange);
      window.removeEventListener("ipaim-offline-change", onChange);
      window.removeEventListener("ipaim-connectivity", onChange);
      window.removeEventListener("ipaim-server-online", onOnline);
      window.removeEventListener("ipaim-session", onSession);
    };
  }, [autoSync, refresh, syncAndDownload]);

  return { online, syncing, operations, localOnly, otherUsersCount, downloadedAt, duplicates, retry, refresh };
}
