import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter, Lora, Nunito, Poppins, Source_Sans_3 } from "next/font/google";
import "./globals.css";
import "./design-system.css";
import "./ui-styles.css";
import "./studio.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Polices proposées dans Paramètres → Apparence.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"] });
const sourceSans = Source_Sans_3({ variable: "--font-source", subsets: ["latin"] });
const lora = Lora({ variable: "--font-lora", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "IPAIM | Gestion scolaire",
  description: "Tableau de bord de gestion des admissions et inscriptions",
  // Installable comme une application (l'espace étudiant a son propre manifeste).
  manifest: "/ipaim.webmanifest",
  applicationName: "IPAIM Gestion scolaire",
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
      className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} ${poppins.variable} ${nunito.variable} ${sourceSans.variable} ${lora.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: CAPTURE_INSTALL }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
