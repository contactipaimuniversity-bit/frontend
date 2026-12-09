// Version déployée du site : comparée par chaque page ouverte à la sienne.
export const dynamic = "force-static";

export function GET() {
  return Response.json({ version: process.env.NEXT_PUBLIC_BUILD_ID ?? "" });
}
