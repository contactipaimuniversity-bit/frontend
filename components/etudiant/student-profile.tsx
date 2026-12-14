"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ChevronRight, Download, IdCard, KeyRound, UserX, X } from "lucide-react";
import { Avatar, Loaded, ScreenHeader, Section } from "@/components/etudiant/student-ui";
import { NotificationsSetting } from "@/components/etudiant/student-notifications";
import { useInstall } from "@/lib/student-install";
import { forgetPushForSignOut } from "@/lib/student-push";
import { CardInfo, StudentProfile, StudentResource, setStudentToken, shortDate, signOutStudent, studentPost, useStudentResource } from "@/lib/student-api";

// ---------- Profil ----------

export function ProfileScreen({ profile, photo }: { profile: StudentResource<StudentProfile>; photo: string | null }) {
  const install = useInstall();
  const [iosHelp, setIosHelp] = useState(false);

  const signOut = () => {
    if (!window.confirm("Se déconnecter ? Les données enregistrées sur ce téléphone seront effacées.")) return;
    // Ce téléphone cesse de recevoir les annonces de ce compte, puis la session s'efface.
    void forgetPushForSignOut().finally(signOutStudent);
  };

  return (
    <div className="stu-screen">
      <ScreenHeader title="Profil" />
      <Loaded resource={profile} lines={4}>
        {({ etudiant, inscription }) => (
          <>
            <section className="stu-profile-card">
              <Avatar photo={photo} name={`${etudiant.prenom} ${etudiant.nom}`} size={72} />
              <div>
                <h2>{etudiant.prenom} {etudiant.nom}</h2>
                <p>{etudiant.matricule ?? "Matricule non attribué"}</p>
                {inscription && <p>{inscription.classe?.nom ?? `${inscription.filiere} · ${inscription.niveau}`}</p>}
              </div>
            </section>

            <div className="stu-card stu-menu">
              <Link href="/etudiant/carte"><IdCard aria-hidden="true" />Ma carte d&apos;étudiant<ChevronRight aria-hidden="true" /></Link>
              <Link href="/etudiant/absences"><UserX aria-hidden="true" />Absences et retards<ChevronRight aria-hidden="true" /></Link>
              <Link href="/etudiant/mot-de-passe"><KeyRound aria-hidden="true" />Changer mon mot de passe<ChevronRight aria-hidden="true" /></Link>
              {!install.installed && (install.canPrompt || install.ios) && (
                <button type="button" onClick={() => (install.canPrompt ? void install.prompt() : setIosHelp(true))}>
                  <Download aria-hidden="true" />Installer l&apos;application<ChevronRight aria-hidden="true" />
                </button>
              )}
            </div>

            <NotificationsSetting />

            {iosHelp && (
              <div className="stu-info">
                <p>Sur iPhone : touche <strong>Partager</strong> dans Safari, puis <strong>« Sur l&apos;écran d&apos;accueil »</strong>.</p>
                <button type="button" className="stu-icon-button" onClick={() => setIosHelp(false)} aria-label="Fermer"><X size={16} aria-hidden="true" /></button>
              </div>
            )}

            <Section title="Informations personnelles">
              <dl className="stu-recap">
                <div><dt>Date de naissance</dt><dd>{etudiant.dateNaissance ? `${shortDate(etudiant.dateNaissance, { day: "numeric", month: "long", year: "numeric" })}${etudiant.lieuNaissance ? ` à ${etudiant.lieuNaissance}` : ""}` : "—"}</dd></div>
                <div><dt>Téléphone</dt><dd>{etudiant.telephone ?? "—"}</dd></div>
                <div><dt>Quartier</dt><dd>{etudiant.quartier ?? "—"}</dd></div>
                <div><dt>Parent / tuteur</dt><dd>{[etudiant.tuteurPrenom, etudiant.tuteurNom].filter(Boolean).join(" ") || "—"}{etudiant.tuteurTelephone ? ` · ${etudiant.tuteurTelephone}` : ""}</dd></div>
                {inscription && <div><dt>Inscription</dt><dd>{inscription.anneeScolaire}{inscription.viaBourse ? " · boursier" : ""}</dd></div>}
              </dl>
              <p className="stu-footnote">Pour corriger une information, adresse-toi à la scolarité.</p>
            </Section>

            <button type="button" className="stu-button stu-button-danger" onClick={signOut}>
              Se déconnecter
            </button>
          </>
        )}
      </Loaded>
    </div>
  );
}

// ---------- Carte d'étudiant ----------

export function CardScreen({ profile, photo }: { profile: StudentProfile | null; photo: string | null }) {
  const card = useStudentResource<CardInfo>("/etudiant/moi/carte");
  const [qr, setQr] = useState<string | null>(null);
  const token = card.data?.carte?.jeton;

  useEffect(() => {
    if (!token) return;
    let active = true;
    void import("qrcode").then(({ default: QRCode }) =>
      QRCode.toDataURL(token, { errorCorrectionLevel: "M", margin: 1, width: 640, color: { dark: "#23262f", light: "#ffffff" } }).then((url) => {
        if (active) setQr(url);
      }),
    );
    return () => {
      active = false;
    };
  }, [token]);

  const student = profile?.etudiant;
  const inscription = profile?.inscription;
  return (
    <div className="stu-screen stu-card-screen">
      <ScreenHeader title="Ma carte d'étudiant" back="/etudiant" />
      <Loaded resource={card} lines={5}>
        {(data) =>
          data.carte ? (
            <>
              <article className="stu-idcard">
                <header className="stu-idcard-top">
                  <Image src="/etudiant/icon-192.png" alt="" width={34} height={34} unoptimized />
                  <div>
                    <strong>Carte d&apos;étudiant</strong>
                    <span>IPAIM University · Brazzaville</span>
                  </div>
                </header>
                <svg className="stu-idcard-chevrons" viewBox="0 0 30 200" preserveAspectRatio="xMidYMin slice" aria-hidden>
                  {[0, 1, 2, 3, 4].map((index) => <path key={index} d={`M0 ${index * 44 + 22} L18 ${index * 44 + 4} L28 ${index * 44 + 4} L10 ${index * 44 + 22} L28 ${index * 44 + 40} L18 ${index * 44 + 40} Z`} />)}
                </svg>
                <div className="stu-idcard-id">
                  <Avatar photo={photo} name={student ? `${student.prenom} ${student.nom}` : ""} size={84} />
                  <div>
                    <p className="stu-idcard-no">
                      N° {student?.matricule ?? "—"}
                      {inscription && <em>{inscription.niveau}</em>}
                    </p>
                    <h2>{student?.nom}</h2>
                    <p>{student?.prenom}</p>
                    <dl>
                      <div><dt>Filière</dt><dd>{inscription?.filiere ?? "—"}</dd></div>
                      <div><dt>Année académique</dt><dd>{data.anneeScolaire}</dd></div>
                    </dl>
                  </div>
                </div>
                <footer className="stu-idcard-foot">
                  <span>Délivrée le {shortDate(data.carte.creeLe, { day: "2-digit", month: "2-digit", year: "numeric" })}</span>
                  <b>Expire le {shortDate(data.carte.valableJusquau, { day: "2-digit", month: "2-digit", year: "numeric" })}</b>
                </footer>
              </article>
              <section className="stu-idcard-back" aria-label="Code de contrôle">
                <div className="stu-idcard-qr">
                  {/* eslint-disable-next-line @next/next/no-img-element -- QR généré sur l'appareil */}
                  {qr ? <img src={qr} alt="Code QR de la carte d'étudiant" /> : <span className="stu-qr-placeholder" />}
                </div>
                <p>Présentez ce code à l&apos;entrée et à l&apos;appel en cours.</p>
              </section>
              <p className="stu-footnote stu-footnote-center">Disponible sans connexion. Carte perdue ? Prévenez la scolarité.</p>
            </>
          ) : (
            <div className="stu-info">
              <p>Pas encore de carte pour {data.anneeScolaire}. Elle apparaîtra ici une fois éditée par la scolarité.</p>
            </div>
          )
        }
      </Loaded>
    </div>
  );
}

// ---------- Mot de passe ----------

export function PasswordScreen() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (next.length < 8) return setMessage({ tone: "bad", text: "Le nouveau mot de passe doit contenir au moins 8 caractères." });
    if (next !== confirm) return setMessage({ tone: "bad", text: "Les deux mots de passe sont différents." });
    setBusy(true);
    setMessage(null);
    try {
      const result = await studentPost<{ access_token: string }>("/etudiant/moi/mot-de-passe", { motDePasse: current, nouveauMotDePasse: next });
      setStudentToken(result.access_token);
      setCurrent("");
      setNext("");
      setConfirm("");
      setMessage({ tone: "ok", text: "Mot de passe modifié. Tes autres appareils sont déconnectés." });
    } catch (failure) {
      setMessage({ tone: "bad", text: failure instanceof Error ? failure.message : "Changement impossible." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stu-screen">
      <ScreenHeader title="Mot de passe" back="/etudiant/profil" />
      <form className="stu-form" onSubmit={(event) => void submit(event)}>
        <div className="stu-box">
        <label className="stu-field"><span>Mot de passe actuel</span><input type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" required /></label>
        <label className="stu-field"><span>Nouveau mot de passe</span><input type="password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" minLength={8} required /></label>
        <label className="stu-field"><span>Confirmation</span><input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" required /></label>
        </div>
        {message && <p className={message.tone === "ok" ? "stu-form-ok" : "stu-form-error"} role="status">{message.text}</p>}
        <div className="stu-form-actions">
          <button type="submit" className="stu-button stu-button-primary" disabled={busy}>{busy ? "Un instant…" : "Enregistrer"}</button>
        </div>
      </form>
    </div>
  );
}
