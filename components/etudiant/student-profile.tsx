"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ChevronRight, Download, IdCard, KeyRound, UserX } from "lucide-react";
import { NotificationsSetting } from "@/components/etudiant/student-notifications";
import { useInstallHelp } from "@/components/etudiant/student-setup";
import { Avatar, EmptyState, Loaded, PasswordField, ScreenHeader, Section, Sheet, closeSheet } from "@/components/etudiant/student-ui";
import { CardInfo, StudentProfile, StudentResource, setStudentToken, shortDate, signOutStudent, studentPost, useStudentResource } from "@/lib/student-api";
import { forgetPushForSignOut } from "@/lib/student-push";
import { phoneText } from "@/lib/words";

// ---------- Profil ----------

export function ProfileScreen({ profile, photo }: { profile: StudentResource<StudentProfile>; photo: string | null }) {
  const install = useInstallHelp();
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);

  // Ce téléphone cesse de recevoir les annonces de ce compte, puis la session s'efface.
  const signOut = () => {
    setBusy(true);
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
                <p>{etudiant.matricule ?? "Matricule pas encore donné"}</p>
                {inscription && <p>{inscription.classe?.nom ?? `${inscription.filiere}, ${inscription.niveau}`}</p>}
              </div>
            </section>

            <div className="stu-menu">
              <Link href="/etudiant/carte"><IdCard aria-hidden="true" />Ma carte d&apos;étudiant<ChevronRight aria-hidden="true" /></Link>
              <Link href="/etudiant/absences"><UserX aria-hidden="true" />Absences et retards<ChevronRight aria-hidden="true" /></Link>
              <Link href="/etudiant/mot-de-passe"><KeyRound aria-hidden="true" />Changer mon mot de passe<ChevronRight aria-hidden="true" /></Link>
              {install.available && <button type="button" onClick={install.start}><Download aria-hidden="true" />Installer l&apos;application<ChevronRight aria-hidden="true" /></button>}
            </div>
            {install.sheet}

            <NotificationsSetting />

            <Section title="Mes informations">
              <dl className="stu-recap">
                <Info label="Date de naissance" value={etudiant.dateNaissance && `${shortDate(etudiant.dateNaissance, { day: "numeric", month: "long", year: "numeric" })}${etudiant.lieuNaissance ? ` à ${etudiant.lieuNaissance}` : ""}`} />
                <Info label="Téléphone" value={phoneText(etudiant.telephone)} />
                <Info label="Quartier" value={etudiant.quartier} />
                <Info label="Parent ou tuteur" value={[[etudiant.tuteurPrenom, etudiant.tuteurNom].filter(Boolean).join(" "), phoneText(etudiant.tuteurTelephone)].filter(Boolean).join(", ")} />
                {inscription && <Info label="Année" value={`${inscription.anneeScolaire}${inscription.viaBourse ? ", avec bourse" : ""}`} />}
              </dl>
              <p className="stu-footnote">Une erreur ? Passe à l&apos;administration de l&apos;école.</p>
            </Section>

            <button type="button" className="stu-button stu-button-danger" onClick={() => setLeaving(true)}>Se déconnecter</button>
            {leaving && (
              <Sheet title="Se déconnecter ?" onClose={() => setLeaving(false)}>
                <div className="stu-steps">
                  <p>Pour revenir, il te faudra ton matricule et ton mot de passe.</p>
                  <button type="button" className="stu-button stu-button-primary stu-button-block" onClick={closeSheet}>Rester</button>
                  <button type="button" className="stu-button stu-button-danger" disabled={busy} onClick={signOut}>{busy ? "Un instant…" : "Se déconnecter"}</button>
                </div>
              </Sheet>
            )}
            <p className="stu-footnote stu-footnote-center">IPAIM Étudiant, par PEJOSOFT CORPORATION</p>
          </>
        )}
      </Loaded>
    </div>
  );
}

const Info = ({ label, value }: { label: string; value?: string | null }) => (
  <div><dt>{label}</dt><dd className={value ? "" : "stu-muted"}>{value || "Pas renseigné"}</dd></div>
);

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
    <div className="stu-screen">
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
              <section className="stu-idcard-back" aria-label="Code de la carte">
                <div className="stu-idcard-qr">
                  {/* eslint-disable-next-line @next/next/no-img-element -- QR généré sur l'appareil */}
                  {qr ? <img src={qr} alt="Code de la carte d'étudiant" /> : <span className="stu-qr-placeholder" />}
                </div>
                <p>Montre ce code à l&apos;entrée et à l&apos;appel.</p>
              </section>
              <p className="stu-footnote stu-footnote-center">Marche sans internet. Carte perdue ? Préviens l&apos;administration.</p>
            </>
          ) : (
            <EmptyState title="Ta carte n'est pas encore prête." text="Elle s'affichera ici dès que l'école l'aura faite." />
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (next.length < 8) return setError("Le nouveau mot de passe est trop court : 8 lettres ou chiffres au moins.");
    setBusy(true);
    setError("");
    try {
      const result = await studentPost<{ access_token: string }>("/etudiant/moi/mot-de-passe", { motDePasse: current, nouveauMotDePasse: next });
      setStudentToken(result.access_token);
      setDone(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Ça n'a pas marché. Réessaie dans un instant.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stu-screen">
      <ScreenHeader title="Changer mon mot de passe" back="/etudiant/profil" />
      {done ? (
        <EmptyState title="C'est changé." text="Utilise ton nouveau mot de passe la prochaine fois." />
      ) : (
        <form className="stu-form" onSubmit={(event) => void submit(event)}>
          <div className="stu-box">
            <PasswordField label="Ton mot de passe actuel" value={current} onChange={setCurrent} autoComplete="current-password" />
            <PasswordField label="Ton nouveau mot de passe" value={next} onChange={setNext} clear hint="8 lettres ou chiffres au moins." autoComplete="new-password" />
          </div>
          {error && <p className="stu-form-error" role="alert">{error}</p>}
          <div className="stu-form-actions">
            <button type="submit" className="stu-button stu-button-primary" disabled={busy}>{busy ? "Un instant…" : "Enregistrer"}</button>
          </div>
          <p className="stu-footnote stu-footnote-center">Oublié ? Demande un code à l&apos;administration.</p>
        </form>
      )}
    </div>
  );
}
