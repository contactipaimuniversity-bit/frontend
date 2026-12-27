"use client";

import { FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { Camera, Check, CircleCheck, LogOut, Pencil } from "lucide-react";
import { askConfirm, toast } from "@/components/feedback";
import { InstallAppLine } from "@/components/install-app";
import { ProfilePhotoCard, UserAvatar } from "@/components/student-photo";
import { FormActions, Modal, PillChoice, messageOf, useAction } from "@/components/ui-kit";
import { apiFetch } from "@/lib/api";
import { clearAppCacheAndReload } from "@/lib/app-cache";
import { canUseFingerprint, checkFingerprint, fingerprintOf, readFingerprints, turnOffFingerprint, turnOnFingerprint, watchFingerprints } from "@/lib/fingerprint";
import { navigateTo, pathForView } from "@/lib/routes";
import { COLOR_PRESETS, ColorMode, ColorPresetId, TEXT_SIZES, TextSizeId, UI_STYLES, UiStyleId, applyColorMode, applyColorPreset, applyTextSize, applyUiStyle, readColorMode, readColorPreset, readTextSize, readUiStyle, subscribeToColorMode, subscribeToColorPreset, subscribeToTypography, subscribeToUiStyle } from "@/lib/theme";
import { User } from "@/lib/types";

// Tout ce qui ne regarde que soi : sa photo, son mot de passe, la taille du
// texte. Le seul endroit pour se déconnecter.

type Window = "photo" | "nom" | "mot-de-passe" | "empreinte" | null;

export function MyAccountPage({ user, onLogout, onUpdated }: { user: User | null; onLogout: () => void; onUpdated: (user: User) => void }) {
  const [open, setOpen] = useState<Window>(null);
  const close = () => setOpen(null);
  const [able, setAble] = useState(false);
  const fingerprint = fingerprintOf(useSyncExternalStore(watchFingerprints, readFingerprints, () => ""), user?.id);
  useEffect(() => {
    void canUseFingerprint().then(setAble);
    void checkFingerprint(user?.id).catch(() => undefined);
  }, [user?.id]);
  const name = [user?.prenom, user?.nom].filter(Boolean).join(" ") || "Mon compte";
  const reload = async () => {
    if (!(await askConfirm({ title: "Recharger le logiciel ?", message: "Vous restez connecté et rien de ce que vous avez saisi n'est perdu, même sans internet.", confirmLabel: "Recharger" }))) return;
    await clearAppCacheAndReload().catch((failure) => toast(messageOf(failure, "Le logiciel n'a pas pu se recharger."), "error"));
  };
  const leave = async () => {
    if (await askConfirm({ title: "Se déconnecter ?", message: fingerprint ? "Pour revenir, touchez l'icône de l'empreinte ou du visage, ou tapez votre mot de passe." : "Il faudra votre email et votre mot de passe pour revenir.", confirmLabel: "Se déconnecter" })) onLogout();
  };
  return (
    <div className="content-scroll sheet narrow">
      <header className="sheet-head">
        <button type="button" className="sheet-photo" aria-label="Changer ma photo" onClick={() => setOpen("photo")}><UserAvatar user={user} /><span><Camera size={16} aria-hidden="true" /></span></button>
        <div className="sheet-who">
          <h2>{name}</h2>
          <p>{[user?.poste?.nom ?? (user?.role === "admin" ? "Administrateur" : null), user?.email].filter(Boolean).join(" · ")}</p>
        </div>
        <button type="button" className="secondary-button" onClick={() => setOpen("nom")}><Pencil size={17} aria-hidden="true" /> Modifier</button>
      </header>
      <Look />
      <section className="sheet-part">
        <h2>Autres</h2>
        <ul className="menu-lines">
          <li><button type="button" onClick={() => setOpen("mot-de-passe")}><strong>Changer mon mot de passe</strong></button></li>
          {fingerprint ? (
            <li><button type="button" onClick={() => setOpen("empreinte")}><strong>Empreinte ou visage <em className="mark ok"><Check size={15} aria-hidden="true" /> Activé</em></strong><small>Sur cet appareil, vous entrez sans taper votre mot de passe</small></button></li>
          ) : able && (
            <li><button type="button" onClick={() => setOpen("empreinte")}><strong>Entrer avec mon empreinte ou mon visage</strong><small>Pas encore activé sur cet appareil</small></button></li>
          )}
          <li><button type="button" onClick={() => navigateTo(pathForView("Mon évaluation"))}><strong>Mon évaluation</strong><small>Mes objectifs, mes notes et celles de mon responsable</small></button></li>
          <InstallAppLine />
          <li><button type="button" onClick={() => navigateTo(pathForView("Synchronisation"))}><strong>Travail sans internet</strong><small>Ce qui attend d&apos;être envoyé</small></button></li>
          <li><button type="button" onClick={() => void reload()}><strong>Un écran s&apos;affiche mal ?</strong><small>Recharger le logiciel sur cet appareil</small></button></li>
        </ul>
      </section>
      <div className="sheet-links"><button type="button" className="secondary-button" onClick={() => void leave()}><LogOut size={18} aria-hidden="true" /> Se déconnecter</button><button type="button" className="link-button" onClick={() => navigateTo(pathForView("À propos du SGI"))}>À propos du logiciel</button></div>
      {open === "photo" && <Modal title="Ma photo" onClose={close}><div className="entity-form"><ProfilePhotoCard user={user} onUpdated={onUpdated} /><div className="form-actions"><button type="button" className="primary-button compact" onClick={close}>Fermer</button></div></div></Modal>}
      {open === "nom" && user && <IdentityModal user={user} onClose={close} onUpdated={onUpdated} />}
      {open === "empreinte" && user && <FingerprintModal user={user} active={Boolean(fingerprint)} onClose={close} />}
      {open === "mot-de-passe" && user && <PasswordModal user={user} onClose={close} onUpdated={onUpdated} />}
    </div>
  );
}

// ---------- Affichage ----------

function Look() {
  const mode = useSyncExternalStore(subscribeToColorMode, readColorMode, () => "light" as ColorMode);
  const size = useSyncExternalStore(subscribeToTypography, readTextSize, () => "normal" as TextSizeId);
  const style = useSyncExternalStore(subscribeToUiStyle, readUiStyle, () => "clair" as UiStyleId);
  const color = useSyncExternalStore(subscribeToColorPreset, readColorPreset, () => "ipa" as ColorPresetId);
  return (
    <section className="sheet-part">
      <h2>Affichage sur cet appareil</h2>
      <PillChoice label="Fond" value={mode} onChange={applyColorMode} choices={[{ value: "light", label: "Clair" }, { value: "dark", label: "Sombre" }]} />
      <PillChoice label="Taille du texte" value={size} onChange={applyTextSize} choices={TEXT_SIZES.map((item) => ({ value: item.id, label: item.label }))} />
      <details className="sheet-more">
        <summary>Couleurs et style</summary>
        <div className="entity-form">
          <PillChoice label="Couleurs" value={color} onChange={applyColorPreset} choices={COLOR_PRESETS.map((item) => ({ value: item.id, label: item.label }))} />
          <PillChoice label="Style" value={style} onChange={applyUiStyle} choices={UI_STYLES.map((item) => ({ value: item.id, label: item.label }))} />
        </div>
      </details>
    </section>
  );
}

// ---------- Nom et mot de passe ----------

function IdentityModal({ user, onClose, onUpdated }: { user: User; onClose: () => void; onUpdated: (user: User) => void }) {
  const [form, setForm] = useState({ prenom: user.prenom ?? "", nom: user.nom, email: user.email });
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      onUpdated(await apiFetch<User>("/utilisateurs/me", { method: "PATCH", body: JSON.stringify(form), silent: true }));
      toast("Vos informations sont enregistrées.");
      onClose();
    });
  };
  return (
    <Modal title="Mes informations" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <div className="form-grid">
          <label>Prénom<input value={form.prenom} onChange={(event) => setForm({ ...form, prenom: event.target.value })} /></label>
          <label>Nom<input required value={form.nom} onChange={(event) => setForm({ ...form, nom: event.target.value })} /></label>
        </div>
        <label>Adresse email<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />{form.email !== user.email && <small>C&apos;est avec cette adresse que vous vous connecterez.</small>}</label>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

function PasswordModal({ user, onClose, onUpdated }: { user: User; onClose: () => void; onUpdated: (user: User) => void }) {
  const [form, setForm] = useState({ ancien: "", nouveau: "" });
  const [shown, setShown] = useState(false);
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      onUpdated(await apiFetch<User>("/utilisateurs/me", { method: "PATCH", body: JSON.stringify({ nom: user.nom, prenom: user.prenom ?? "", email: user.email, ancienMotDePasse: form.ancien, nouveauMotDePasse: form.nouveau }), silent: true }));
      const hadFingerprint = Boolean(fingerprintOf(readFingerprints(), user.id));
      await checkFingerprint(user.id).catch(() => undefined);
      toast(hadFingerprint ? "Votre mot de passe est changé. Activez de nouveau votre empreinte ou votre visage." : "Votre mot de passe est changé.");
      onClose();
    });
  };
  const type = shown ? "text" : "password";
  return (
    <Modal title="Changer mon mot de passe" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <input type="hidden" autoComplete="username" value={user.email} readOnly />
        <label>Mot de passe actuel<input required autoFocus type={type} autoComplete="current-password" value={form.ancien} onChange={(event) => setForm({ ...form, ancien: event.target.value })} /></label>
        <label>Nouveau mot de passe<input required minLength={8} type={type} autoComplete="new-password" value={form.nouveau} onChange={(event) => setForm({ ...form, nouveau: event.target.value })} /><small>Au moins 8 caractères.</small></label>
        <label className="check-line"><input type="checkbox" checked={shown} onChange={(event) => setShown(event.target.checked)} /><span>Voir ce que j&apos;écris</span></label>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label="Changer le mot de passe" onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- Empreinte ou visage ----------

function FingerprintModal({ user, active, onClose }: { user: User; active: boolean; onClose: () => void }) {
  // Retenu à l'ouverture : la fenêtre ne change pas de contenu juste avant de se fermer.
  const [wasActive] = useState(active);
  const [password, setPassword] = useState("");
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await turnOnFingerprint(user, password);
      toast("C'est activé. La prochaine fois, touchez l'icône sur la page de connexion.");
      onClose();
    });
  };
  const remove = async () => {
    if (!(await askConfirm({ title: "Retirer l'empreinte ou le visage de cet appareil\u00a0?", message: "Il faudra taper votre mot de passe pour entrer.", confirmLabel: "Retirer", danger: true }))) return;
    await action.run(async () => {
      await turnOffFingerprint(user);
      toast("C'est retiré de cet appareil.");
      onClose();
    });
  };
  return (
    <Modal title="Empreinte ou visage" onClose={onClose}>
      {wasActive ? (
        <div className="entity-form">
          <p className="all-paid"><CircleCheck size={20} aria-hidden="true" /> C&apos;est activé sur cet appareil.</p>
          <p>Pour entrer, touchez « Empreinte ou visage » sur la page de connexion.</p>
          <div className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void remove()}>Retirer de cet appareil</button></div>
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <div className="form-actions"><button type="button" className="primary-button compact" onClick={onClose}>Fermer</button></div>
        </div>
      ) : (
        <form className="entity-form" onSubmit={submit}>
          <p>Faites-le seulement sur votre propre appareil : toute personne qui sait le déverrouiller pourra entrer dans votre compte.</p>
          <input type="hidden" autoComplete="username" value={user.email} readOnly />
          <label>Votre mot de passe<input required autoFocus type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /><small>Ensuite, l&apos;appareil vous demandera votre empreinte ou votre visage.</small></label>
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <FormActions busy={action.busy} busyLabel="Un instant…" label="Activer" onCancel={onClose} />
        </form>
      )}
    </Modal>
  );
}
