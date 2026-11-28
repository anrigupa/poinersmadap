"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentSession } from "@/features/auth/actions/authActions";
import {
  StudentDashboardData,
  StudentProfileSummary,
  StudentPointsSummary,
  MonthlyTrendItem,
  CategoryBreakdownItem,
  StudentViolationHistoryItem,
  ViolationStatusLevel,
} from "@/features/student-dashboard/types";
import { getStudentsAction } from "@/features/students/actions";
import { StudentItem } from "@/features/students/types";
import { formatMakassarDate } from "@/lib/dateUtils";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves only the display full_name for reporting teachers already referenced
 * by the student's own RLS-verified violation rows. Never exposes email, phone,
 * NIP, role metadata, or unrelated teacher records.
 */
async function resolveReportingTeacherNames(
  teacherIds: string[]
): Promise<Map<string, string>> {
  const nameMap = new Map<string, string>();
  const validIds = Array.from(
    new Set(teacherIds.filter((id) => UUID_REGEX.test(id)))
  );

  if (validIds.length === 0 || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return nameMap;
  }

  try {
    const adminClient = createAdminClient();
    const { data, error } = await adminClient
      .from("teachers")
      .select("id, profiles:profile_id (full_name)")
      .in("id", validIds);

    if (!error && data) {
      for (const row of data as any[]) {
        const profile = Array.isArray(row.profiles)
          ? row.profiles[0]
          : row.profiles;
        const fullName =
          typeof profile?.full_name === "string" ? profile.full_name.trim() : "";
        if (row.id && fullName) {
          nameMap.set(row.id, fullName);
        }
      }
    }
  } catch (err) {
    console.warn("Reporting teacher display name resolution failed:", err);
  }

  return nameMap;
}

function isSupabaseLive(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return Boolean(
    url &&
    url !== "https://placeholder-project.supabase.co" &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

// -------------------------------------------------------------
// STATUS LEVEL CALCULATOR (0-35 Aman, 36-75 SP1, 76-150 SP2, 151+ SP3)
// -------------------------------------------------------------

export async function calculateViolationLevel(points: number): Promise<{
  level: ViolationStatusLevel;
  levelColor: "emerald" | "amber" | "orange" | "rose";
  minPoints: number;
  maxPoints: number;
  nextThreshold: number;
  pointsToNextLevel: number;
  progressBarPercent: number;
  levelDescription: string;
  sanctionAuthority: string;
  recommendation: string;
}> {
  if (points <= 35) {
    return {
      level: "Aman",
      levelColor: "emerald",
      minPoints: 0,
      maxPoints: 35,
      nextThreshold: 36,
      pointsToNextLevel: Math.max(36 - points, 0),
      // Scale 0-35 points to 0-100% of the safe bucket
      progressBarPercent: Math.min(Math.round((points / 35) * 100), 100),
      levelDescription: "Kondisi kedisiplinan dan tata tertib Anda berstatus AMAN.",
      sanctionAuthority: "Wali Kelas",
      recommendation: "Pertahankan ketertiban dan budi pekerti baik Anda selama di sekolah.",
    };
  }

  if (points <= 75) {
    return {
      level: "SP1",
      levelColor: "amber",
      minPoints: 36,
      maxPoints: 75,
      nextThreshold: 76,
      pointsToNextLevel: Math.max(76 - points, 0),
      // Scale 36-75 points to 0-100% of the SP1 bucket
      progressBarPercent: Math.min(Math.round(((points - 35) / 40) * 100), 100),
      levelDescription: "Anda dalam status Surat Peringatan 1 (SP1).",
      sanctionAuthority: "Wali Kelas & Guru BK",
      recommendation: "Wajib melakukan pembinaan dan bimbingan bersama Wali Kelas Anda.",
    };
  }

  if (points <= 150) {
    return {
      level: "SP2",
      levelColor: "orange",
      minPoints: 76,
      maxPoints: 150,
      nextThreshold: 151,
      pointsToNextLevel: Math.max(151 - points, 0),
      // Scale 76-150 points to 0-100% of the SP2 bucket
      progressBarPercent: Math.min(Math.round(((points - 75) / 75) * 100), 100),
      levelDescription: "Anda dalam status Surat Peringatan 2 (SP2).",
      sanctionAuthority: "Guru BK & Bidang Kesiswaan",
      recommendation: "Pemanggilan Orang Tua / Wali Murid ke Ruang Bimbingan Konseling.",
    };
  }

  return {
    level: "SP3 (Kepala Sekolah)",
    levelColor: "rose",
    minPoints: 151,
    maxPoints: 200,
    nextThreshold: 200,
    pointsToNextLevel: 0,
    progressBarPercent: 100,
    levelDescription: "Anda dalam status Surat Peringatan 3 (SP3 / Tingkat Kritis).",
    sanctionAuthority: "Kepala Sekolah & Dewan Guru",
    recommendation: "Konferensi Kasus Khusus, Pemanggilan Orang Tua oleh Kepala Sekolah & Ancaman Skorsing.",
  };
}

// -------------------------------------------------------------
// GET STUDENT DASHBOARD DATA
// -------------------------------------------------------------

export async function getStudentDashboardData(
  overrideProfileId?: string,
  overrideNis?: string
): Promise<StudentDashboardData> {
  const session = await getCurrentSession();
  if (!session) {
    throw new Error("Akses ditolak: Anda harus login untuk mengakses dashboard ini.");
  }

  // Strict personal data isolation (SEC-IDOR-02 Hardened):
  // Only administrators are permitted to override target profileId / NIS.
  // Students and non-admin teachers are strictly bound to their own session.
  const isAdmin = session.user.role === "admin";
  const isStudent = session.user.role === "siswa";
  const currentUserId = isAdmin && overrideProfileId ? overrideProfileId : session.user.id;
  const currentNis = isAdmin && overrideNis ? overrideNis : session.user.nis;

  const supabase = isSupabaseLive() ? await createClient() : null;

  // 1. Resolve Student Record (Prefer RLS-enforced authenticated client first)
  let student: StudentItem | undefined;

  if (supabase && (isStudent || isAdmin)) {
    try {
      let studentQuery = supabase
        .from("students")
        .select(
          `
          id,
          profile_id,
          nis,
          nisn,
          class_name,
          gender,
          parent_name,
          parent_phone,
          total_violation_points,
          total_merit_points,
          status,
          created_at,
          profiles:profile_id (
            id,
            email,
            full_name
          )
        `
        );

      if (isAdmin && overrideNis && !overrideProfileId) {
        studentQuery = studentQuery.eq("nis", overrideNis);
      } else {
        studentQuery = studentQuery.eq("profile_id", currentUserId);
      }

      const { data: studentRow, error: studentErr } = await studentQuery.maybeSingle();

      if (!studentErr && studentRow) {
        const prof = Array.isArray(studentRow.profiles)
          ? studentRow.profiles[0]
          : studentRow.profiles;
        student = {
          id: studentRow.id,
          profileId: studentRow.profile_id,
          nisn: studentRow.nisn || "",
          nis: studentRow.nis,
          fullName: prof?.full_name || session.user.fullName || "Siswa SMADAP",
          email: prof?.email || session.user.email || `${studentRow.nis}@smadap.sch.id`,
          className: studentRow.class_name,
          gender: (studentRow.gender as "L" | "P") || "L",
          totalViolationPoints: studentRow.total_violation_points || 0,
          totalMeritPoints: studentRow.total_merit_points || 0,
          status: studentRow.status || "active",
          parentName: studentRow.parent_name,
          parentPhone: studentRow.parent_phone,
          createdAt: studentRow.created_at,
        };
      }
    } catch (err) {
      console.warn("Authenticated student lookup fallback:", err);
    }
  }

  // Fallback for non-cookie test contexts or NIS-based lookup
  if (!student && (isStudent || isAdmin)) {
    const studentsRes = await getStudentsAction({ pageSize: 100 });
    student = studentsRes.items.find(
      (s) => s.profileId === currentUserId || (Boolean(currentNis) && s.nis === currentNis)
    );
  }

  // If student record not found, adopt session profile data cleanly instead of demo student in production
  const violationPoints = student ? student.totalViolationPoints : 0;
  const meritPoints = student ? student.totalMeritPoints : 0;
  const levelInfo = await calculateViolationLevel(violationPoints);

  const profile: StudentProfileSummary = {
    id: student?.id || session.user.id || "student-profile",
    fullName: student?.fullName || session.user.fullName || "Siswa SMAN 2 Pangkep",
    nisn: student?.nisn || (session.user as any).nisn || "-",
    nis: student?.nis || (session.user as any).nis || "-",
    email: student?.email || session.user.email || "-",
    className: student?.className || (session.user as any).className || "-",
    gender: (student?.gender as any) || "L",
    parentName: student?.parentName || "-",
    parentPhone: student?.parentPhone || "-",
    status: student?.status || "active",
  };

  const points: StudentPointsSummary = {
    totalViolationPoints: violationPoints,
    totalMeritPoints: meritPoints,
    netPoints: Math.max(violationPoints - meritPoints, 0),
    currentLevel: levelInfo.level,
    levelColor: levelInfo.levelColor,
    minPoints: levelInfo.minPoints,
    maxPoints: levelInfo.maxPoints,
    nextThreshold: levelInfo.nextThreshold,
    pointsToNextLevel: levelInfo.pointsToNextLevel,
    progressBarPercent: levelInfo.progressBarPercent,
    levelDescription: levelInfo.levelDescription,
    sanctionAuthority: levelInfo.sanctionAuthority,
    recommendation: levelInfo.recommendation,
  };

  // 2. Fetch Actual Incident History from public.student_violations (RLS Enforced + Strict Student Isolation)
  const history: StudentViolationHistoryItem[] = [];
  const activeViolationsForAnalytics: Array<{
    points: number;
    incidentDate: string;
    categoryName: string;
    severityLevel: number;
    colorCode?: string | null;
  }> = [];

  if (supabase && student?.id && (isStudent || isAdmin)) {
    try {
      const { data: violationRows, error: violationError } = await supabase
        .from("student_violations")
        .select(
          `
          id,
          student_id,
          violation_type_id,
          reported_by,
          points,
          notes,
          evidence_url,
          incident_date,
          status,
          created_at,
          violation_types:violation_type_id (
            code,
            name,
            violation_categories:category_id (
              name,
              severity_level,
              color_code
            )
          ),
          teachers:reported_by (
            id,
            profiles:profile_id (
              full_name
            )
          )
        `
        )
        .eq("student_id", student.id)
        .order("incident_date", { ascending: false });

      if (violationError) {
        console.error("Failed to fetch student violation history:", violationError.message);
      } else if (violationRows) {
        // Defense-in-depth: keep only rows strictly matching resolved student.id
        const ownRows = (violationRows as any[]).filter(
          (row) => row.student_id === student.id
        );

        // Batch-resolve full_name only for reporting teachers whose profile name was blocked by profiles RLS
        const unresolvedTeacherIds: string[] = [];
        for (const row of ownRows) {
          const teacher = Array.isArray(row.teachers)
            ? row.teachers[0]
            : row.teachers;
          const teacherProfile = Array.isArray(teacher?.profiles)
            ? teacher.profiles[0]
            : teacher?.profiles;
          if (!teacherProfile?.full_name && typeof row.reported_by === "string") {
            unresolvedTeacherIds.push(row.reported_by);
          }
        }

        const resolvedTeacherNames =
          await resolveReportingTeacherNames(unresolvedTeacherIds);

        for (const row of ownRows) {
          const vType = Array.isArray(row.violation_types)
            ? row.violation_types[0]
            : row.violation_types;
          const vCat = Array.isArray(vType?.violation_categories)
            ? vType.violation_categories[0]
            : vType?.violation_categories;
          const teacher = Array.isArray(row.teachers)
            ? row.teachers[0]
            : row.teachers;
          const teacherProfile = Array.isArray(teacher?.profiles)
            ? teacher.profiles[0]
            : teacher?.profiles;

          const incDate = row.incident_date || row.created_at;
          const formattedDate = formatMakassarDate(incDate);
          const categoryName = vCat?.name || "Umum";
          const rowPoints = Number(row.points) || 0;
          const rowStatus = row.status || "confirmed";

          const directFullName =
            typeof teacherProfile?.full_name === "string"
              ? teacherProfile.full_name.trim()
              : "";
          const scopedFullName =
            typeof row.reported_by === "string"
              ? resolvedTeacherNames.get(row.reported_by) || ""
              : "";
          const reportingTeacherName =
            directFullName || scopedFullName || "Guru Pelapor";

          history.push({
            id: row.id,
            ruleCode: vType?.code || "V-01",
            violationName: vType?.name || "Pelanggaran Tata Tertib",
            categoryName,
            points: rowPoints,
            incidentDate: incDate,
            formattedDate,
            notes: row.notes || "-",
            reportingTeacherName,
            evidenceUrl: row.evidence_url || null,
            status: rowStatus,
          });

          if (rowStatus !== "cancelled") {
            activeViolationsForAnalytics.push({
              points: rowPoints,
              incidentDate: incDate,
              categoryName,
              severityLevel: Number(vCat?.severity_level) || 1,
              colorCode: vCat?.color_code,
            });
          }
        }
      }
    } catch (err) {
      console.error("Unexpected error fetching student violation history:", err);
    }
  }

  // 3. Monthly Trends (Semester Ganjil: Juli - Desember in Asia/Makassar)
  const semesterMonths = [
    { monthIndex: 7, label: "Jul" },
    { monthIndex: 8, label: "Agu" },
    { monthIndex: 9, label: "Sep" },
    { monthIndex: 10, label: "Okt" },
    { monthIndex: 11, label: "Nov" },
    { monthIndex: 12, label: "Des" },
  ];

  const monthlyMap = new Map<number, { points: number; incidentCount: number }>();
  for (const m of semesterMonths) {
    monthlyMap.set(m.monthIndex, { points: 0, incidentCount: 0 });
  }

  for (const item of activeViolationsForAnalytics) {
    const parsedDate = new Date(item.incidentDate);
    if (isNaN(parsedDate.getTime())) continue;
    const monthStr = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Makassar",
      month: "numeric",
    }).format(parsedDate);
    const monthNum = parseInt(monthStr, 10);
    const bucket = monthlyMap.get(monthNum);
    if (bucket) {
      bucket.points += item.points;
      bucket.incidentCount += 1;
    }
  }

  const monthlyTrends: MonthlyTrendItem[] = semesterMonths.map((m) => {
    const bucket = monthlyMap.get(m.monthIndex) || { points: 0, incidentCount: 0 };
    return {
      month: m.label,
      points: bucket.points,
      incidentCount: bucket.incidentCount,
    };
  });

  // 4. Category Breakdown (Derived strictly from actual student_violations records)
  const totalActivePoints = activeViolationsForAnalytics.reduce(
    (sum, item) => sum + item.points,
    0
  );

  const resolveCategoryColor = (
    categoryName: string,
    severityLevel: number,
    colorCode?: string | null
  ): string => {
    const lower = categoryName.toLowerCase();
    if (severityLevel === 3 || lower.includes("berat") || lower.includes("pidana") || colorCode === "#ef4444") {
      return "bg-rose-500";
    }
    if (severityLevel === 2 || lower.includes("sedang") || lower.includes("etika") || colorCode === "#f59e0b") {
      return "bg-amber-500";
    }
    if (lower.includes("kerapian") || lower.includes("seragam") || colorCode === "#10b981") {
      return "bg-emerald-500";
    }
    return "bg-blue-500";
  };

  let categoryBreakdown: CategoryBreakdownItem[] = [];

  if (activeViolationsForAnalytics.length > 0) {
    const categoryMap = new Map<
      string,
      { points: number; count: number; color: string }
    >();

    for (const item of activeViolationsForAnalytics) {
      const existing = categoryMap.get(item.categoryName);
      if (existing) {
        existing.points += item.points;
        existing.count += 1;
      } else {
        categoryMap.set(item.categoryName, {
          points: item.points,
          count: 1,
          color: resolveCategoryColor(
            item.categoryName,
            item.severityLevel,
            item.colorCode
          ),
        });
      }
    }

    categoryBreakdown = Array.from(categoryMap.entries()).map(
      ([categoryName, stats]) => ({
        categoryName,
        points: stats.points,
        count: stats.count,
        color: stats.color,
        percentage:
          totalActivePoints > 0
            ? Math.round((stats.points / totalActivePoints) * 100)
            : 0,
      })
    );
  } else {
    categoryBreakdown = [
      { categoryName: "Kedisiplinan & Waktu", points: 0, count: 0, color: "bg-blue-500", percentage: 0 },
      { categoryName: "Kerapian & Seragam", points: 0, count: 0, color: "bg-emerald-500", percentage: 0 },
      { categoryName: "Etika & Perilaku", points: 0, count: 0, color: "bg-amber-500", percentage: 0 },
      { categoryName: "Pelanggaran Berat & Pidana", points: 0, count: 0, color: "bg-rose-500", percentage: 0 },
    ];
  }

  return {
    profile,
    points,
    monthlyTrends,
    categoryBreakdown,
    history,
  };
}
