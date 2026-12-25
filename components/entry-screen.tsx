import { BrandLogo } from "@/components/brand-logo";

// Un instant, au chargement : le logo sur le fond de l'application, sans attente ajoutée.
export function BootScreen() {
  return (
    <main className="boot-screen" role="status" aria-label="Chargement">
      <BrandLogo compact />
      <span aria-hidden="true" />
    </main>
  );
}
