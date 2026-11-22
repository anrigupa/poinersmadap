import LandingPageClient from "./LandingPageClient";
import { getSiswaTertibStatsAction } from "@/features/students/actions";

export const revalidate = 60;

export default async function LandingPage() {
  const initialStats = await getSiswaTertibStatsAction();

  return <LandingPageClient initialStats={initialStats} />;
}
