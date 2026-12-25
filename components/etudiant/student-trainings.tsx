"use client";

import { useState, useSyncExternalStore } from "react";
import { ArrowUpRight, CloudOff } from "lucide-react";
import { ScreenHeader } from "@/components/etudiant/student-ui";
import { TRAININGS, type Training, outsideTarget } from "@/lib/trainings";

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
  return (
    <div className="stu-screen">
      <ScreenHeader title="Formations" subtitle="Des cours en ligne gratuits, en français" />
      {!online && <div className="stu-info"><CloudOff aria-hidden="true" /><p>Pas d&apos;internet. Tu pourras ouvrir ces cours dès que tu seras connecté.</p></div>}
      <div className="stu-list">{TRAININGS.map((item) => <TrainingCard key={item.url} item={item} online={online} />)}</div>
      <p className="stu-footnote">Pour commencer, crée un compte sur le site du cours. Si tu réussis, tu reçois un certificat ou un badge à mettre sur ton CV.</p>
    </div>
  );
}

function TrainingCard({ item, online }: { item: Training; online: boolean }) {
  const [target] = useState(outsideTarget);
  const Icon = item.icon;
  return (
    // Sans internet, la carte reste lisible mais ne s'ouvre pas.
    <a className={`stu-training t-${item.tone}`} {...(online ? { href: item.url, target, rel: "noreferrer" } : { role: "link", "aria-disabled": true })}>
      <span className="stu-training-icon"><Icon aria-hidden="true" /></span>
      <span className="stu-training-text">
        <small>{item.by}</small>
        <strong>{item.title}</strong>
        <span>{item.note}</span>
      </span>
      {online && <ArrowUpRight className="stu-training-open" aria-hidden="true" />}
    </a>
  );
}
