import { NextResponse } from "next/server";
import { getSiswaTertibStatsAction } from "@/features/students/actions";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const stats = await getSiswaTertibStatsAction();
    return NextResponse.json(stats, {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch (err) {
    console.error("Error fetching siswa tertib stats via GET handler:", err);
    return NextResponse.json(
      { totalSiswaTertib: 0, totalActiveStudents: 0, percentage: 100 },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}
