"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, CloudOff } from "lucide-react";
import { EmptyState, Loaded, ScreenHeader } from "@/components/etudiant/student-ui";
import { useStudentResource } from "@/lib/student-api";
import { type Training, outsideTarget, trainingLook } from "@/lib/trainings";

const watchNetwork = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

// Écran « Formations » : une carte par cours, un toucher ouvre le site du cours.
export function TrainingsScreen() {
  const online = useSyncExternalStore(watchNetwork, () => navigator.onLine, () => true);
  const trainings = useStudentResource<Training[]>("/etudiant/moi/formations");
  const { reload } = trainings;
  // Internet revient pendant qu'on regarde : la liste du jour remplace celle de l'appareil.
  useEffect(() => {
    window.addEventListener("online", reload);
    return () => window.removeEventListener("online", reload);
  }, [reload]);
  return (
    <div className="stu-screen">
      <ScreenHeader title="Formations" subtitle="Des cours en ligne choisis par l'école" />
      {/* Sans internet, un seul message : celui qui dit pourquoi les cartes ne s'ouvrent pas. */}
      <Loaded resource={online ? trainings : { ...trainings, staleSince: null }} lines={4}>
        {(items) => items.length === 0 ? <EmptyState title="Aucune formation pour l'instant." /> : (
          <>
            {!online && <div className="stu-info"><CloudOff aria-hidden="true" /><p>Pas d&apos;internet. Tu pourras ouvrir ces cours dès que tu seras connecté.</p></div>}
            <div className="stu-list">{items.map((item) => <TrainingCard key={item.id} item={item} online={online} />)}</div>
            <p className="stu-footnote">Pour commencer, crée un compte sur le site du cours. À la fin, tu reçois souvent un certificat ou un badge à mettre sur ton CV.</p>
          </>
        )}
      </Loaded>
    </div>
  );
}

function TrainingCard({ item, online }: { item: Training; online: boolean }) {
  const [target] = useState(outsideTarget);
  const { icon: Icon, tone } = trainingLook(item.titre);
  return (
    // Sans internet, la carte reste lisible mais ne s'ouvre pas.
    <a className={`stu-training t-${tone}`} {...(online ? { href: item.lien, target, rel: "noreferrer" } : { role: "link", "aria-disabled": true })}>
      <span className="stu-training-icon"><Icon aria-hidden="true" /></span>
      <span className="stu-training-text">
        <small>{item.organisme}</small>
        <strong>{item.titre}</strong>
        {item.remarque && <span>{item.remarque}</span>}
      </span>
      {online && <ArrowUpRight className="stu-training-open" aria-hidden="true" />}
    </a>
  );
}
