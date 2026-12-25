import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./design-system.css";
import "./ui-styles.css";
import "./studio.css";
import "./clair.css";
import "./parcours.css";

// Figtree, la police de toute l'interface. Le fichier est dans le projet (licence
// libre, à côté) : elle s'affiche tout de suite, même sans internet.
const figtree = localFont({ src: "./fonts/figtree.woff2", variable: "--font-figtree", weight: "300 900" });

export const metadata: Metadata = {
  title: "IPAIM | Système de Gestion Intégré",
  description: "Tableau de bord de gestion des admissions et inscriptions",
  // Installable comme une application (l'espace étudiant a son propre manifeste).
  manifest: "/ipaim.webmanifest",
  applicationName: "IPAIM Système de Gestion Intégré",
  appleWebApp: { capable: true, title: "IPAIM", statusBarStyle: "default" },
};

// Chrome et Edge n'annoncent qu'une fois que l'app est installable (« beforeinstallprompt »),
// parfois avant même que l'application soit chargée : ce petit script, placé dans la
// page, le capte dès le début pour que le bouton « Installer » marche (gestion et étudiant).
const CAPTURE_INSTALL = `window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__ipaimInstall=e;window.dispatchEvent(new Event("ipaim-install-captured"));});window.addEventListener("appinstalled",function(){window.__ipaimInstall=null;});`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="fr"
      className={`${figtree.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: CAPTURE_INSTALL }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
