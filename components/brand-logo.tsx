import Image from "next/image";
import { LOGO_DATA_URL } from "@/lib/brand-logo-data";

// Logo intégré au code : il reste affiché sans connexion.
export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return <Image className={compact ? "brand-logo brand-logo-compact" : "brand-logo"} src={LOGO_DATA_URL} alt="IPAIM University" width={compact ? 46 : 220} height={compact ? 46 : 220} priority unoptimized />;
}
