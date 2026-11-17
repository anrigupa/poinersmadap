import fs from "fs";
import path from "path";
import {
  parseCSV,
  parseAndValidateStudentRows,
  parseAndValidateTeacherRows,
} from "@/lib/utils/csvParser";
import { bulkImportStudentsAction } from "@/features/students/actions";
import { bulkImportTeachersAction } from "@/features/teachers/actions";

async function main() {
  console.log("=== POINER SMADAP: Bulk Account Import Verification Suite ===\n");

  // ----------------------------------------------------------------------------
  // TEST 1: CSV Templates Check
  // ----------------------------------------------------------------------------
  console.log("Test 1: Verify Student and Teacher CSV Templates in public/templates/:");
  const studentTemplatePath = path.join(process.cwd(), "public", "templates", "students_import_template.csv");
  const teacherTemplatePath = path.join(process.cwd(), "public", "templates", "teachers_import_template.csv");

  if (!fs.existsSync(studentTemplatePath)) {
    console.error("❌ FAILED: public/templates/students_import_template.csv missing");
    process.exit(1);
  }
  if (!fs.existsSync(teacherTemplatePath)) {
    console.error("❌ FAILED: public/templates/teachers_import_template.csv missing");
    process.exit(1);
  }

  const studentTemplateContent = fs.readFileSync(studentTemplatePath, "utf-8");
  const teacherTemplateContent = fs.readFileSync(teacherTemplatePath, "utf-8");

  console.log("  Student Template Headers:", studentTemplateContent.split("\n")[0]);
  console.log("  Teacher Template Headers:", teacherTemplateContent.split("\n")[0]);

  if (!studentTemplateContent.includes("nis,nisn,full_name,class_name,gender,parent_name,parent_phone,email,password")) {
    console.error("❌ FAILED: Student template headers do not match specification");
    process.exit(1);
  }

  if (!teacherTemplateContent.includes("nip,full_name,email,password,teacher_type,specialization,phone_number")) {
    console.error("❌ FAILED: Teacher template headers do not match specification");
    process.exit(1);
  }
  console.log("  Result: ✅ PASSED (Templates properly configured and accessible)\n");

  // ----------------------------------------------------------------------------
  // TEST 2: Student CSV Parser & In-CSV Validation
  // ----------------------------------------------------------------------------
  console.log("Test 2: Student CSV Parser, Validation & Duplicate Detection:");
  const sampleStudentCsv = `nis,nisn,full_name,class_name,gender,parent_name,parent_phone,email,password
10701,0071239901,Budi Santoso,X.A,L,Santoso,081234567890,budi.santoso@smadap.sch.id,Siswa10701!
10702,0071239902,Citra Lestari,X.B,P,Lestari,081234567891,citra.lestari@smadap.sch.id,Siswa10702!
10701,0071239903,Budi Duplikat,X.C,L,Santoso,081234567892,budi2@smadap.sch.id,Siswa10703!
10704,,Siti Aisyah,XI.A,P,Aisyah,081234567893,siti.aisyah@smadap.sch.id,Siswa10704!
,0071239905,Tanpa NIS,XI.B,L,Tanpa,081234567894,tanpa@smadap.sch.id,Siswa10705!
10706,0071239906,Email Salah,XI.C,L,Bapak,081234567895,bukan-email,Siswa10706!
`;

  const parsedStudents = parseCSV(sampleStudentCsv);
  const validatedStudents = parseAndValidateStudentRows(parsedStudents.rawRows);

  console.log(`  Total Raw Rows: ${parsedStudents.rawRows.length}`);
  console.log(`  Valid Rows: ${validatedStudents.validRows.length}`);
  console.log(`  Errors Detected: ${validatedStudents.errors.length}`);
  validatedStudents.errors.forEach((e) => console.log(`    - Baris ${e.rowNumber} [${e.field}]: ${e.message}`));

  if (validatedStudents.validRows.length === 3 && validatedStudents.errors.length === 3) {
    console.log("  Result: ✅ PASSED (Exact validation & duplicate prevention verified)\n");
  } else {
    console.error("  Result: ❌ FAILED");
    process.exit(1);
  }

  // ----------------------------------------------------------------------------
  // TEST 3: Teacher CSV Parser & In-CSV Validation
  // ----------------------------------------------------------------------------
  console.log("Test 3: Teacher CSV Parser, Validation & Duplicate Detection:");
  const sampleTeacherCsv = `nip,full_name,email,password,teacher_type,specialization,phone_number
198101012010011001,Ahmad Dahlan S.Pd,ahmad.dahlan@smadap.sch.id,Guru123!,teacher,wali_kelas,0811223344
198202022010022002,Nurul Hidayah M.Pd,nurul.hidayah@smadap.sch.id,Guru123!,counselor,guru_bk,0811223355
198101012010011001,Ahmad Duplikat,ahmad2@smadap.sch.id,Guru123!,teacher,guru_mapel,0811223366
,Tanpa NIP,tanpa.nip@smadap.sch.id,Guru123!,teacher,guru_piket,0811223377
`;

  const parsedTeachers = parseCSV(sampleTeacherCsv);
  const validatedTeachers = parseAndValidateTeacherRows(parsedTeachers.rawRows);

  console.log(`  Total Raw Rows: ${parsedTeachers.rawRows.length}`);
  console.log(`  Valid Rows: ${validatedTeachers.validRows.length}`);
  console.log(`  Errors Detected: ${validatedTeachers.errors.length}`);
  validatedTeachers.errors.forEach((e) => console.log(`    - Baris ${e.rowNumber} [${e.field}]: ${e.message}`));

  if (validatedTeachers.validRows.length === 2 && validatedTeachers.errors.length === 2) {
    console.log("  Result: ✅ PASSED (Teacher validation & duplicate NIP prevention verified)\n");
  } else {
    console.error("  Result: ❌ FAILED");
    process.exit(1);
  }

  // ----------------------------------------------------------------------------
  // TEST 4: Security Guard Enforcement (Rejects Unauthenticated Calls)
  // ----------------------------------------------------------------------------
  console.log("Test 4: RBAC Guard Enforcement (Blocks Unauthenticated Requests):");
  const unauthRes = await bulkImportStudentsAction([validatedStudents.validRows[0]]);
  if (!unauthRes.success && unauthRes.message.includes("Akses ditolak")) {
    console.log("  Unauthenticated Call: Correctly blocked ->", unauthRes.message);
    console.log("  Result: ✅ PASSED (Admin RBAC enforced)\n");
  } else {
    console.error("  Result: ❌ FAILED: Security guard did not reject unauthenticated call");
    process.exit(1);
  }

  // Set admin session for authorized tests
  (globalThis as any).__TEST_SESSION__ = {
    user: {
      id: "4e9e3cde-43fa-4df8-9dd3-e6130e862d57",
      email: "rifaqpatalo07@gmail.com",
      fullName: "adminsmadap",
      role: "admin",
    },
    sessionId: "test-admin-session",
    createdAt: Date.now(),
    expiresAt: Date.now() + 3600000,
  };

  // ----------------------------------------------------------------------------
  // TEST 5: Action Execution Simulation (Student Import as Admin)
  // ----------------------------------------------------------------------------
  console.log("Test 5: Execute bulkImportStudentsAction as Admin:");
  const uniqueNis = `99${Date.now().toString().slice(-3)}`;
  const testRows = [
    {
      rowNumber: 2,
      nis: uniqueNis,
      nisn: `007${uniqueNis}`,
      fullName: "Test Bulk Siswa Automated",
      className: "X.A",
      gender: "L" as const,
      parentName: "Wali Automated",
      parentPhone: "0812999001",
      email: `bulk.student.${uniqueNis}@smadap.sch.id`,
      password: "Password123!",
      raw: {},
    },
  ];

  const res = await bulkImportStudentsAction(testRows);
  console.log("  Import Action Result:", res.success ? "SUCCESS" : "FAILED", "-", res.message);
  if (res.data) {
    console.log(`  Summary: Total=${res.data.total}, Success=${res.data.successCount}, Failures=${res.data.failureCount}`);
  }

  if (res.success && res.data?.successCount === 1) {
    console.log("  Result: ✅ PASSED (Student bulk import action executed)\n");
  } else {
    console.error("  Result: ❌ FAILED:", res);
    process.exit(1);
  }

  // ----------------------------------------------------------------------------
  // TEST 6: Action Execution Simulation (Teacher Import as Admin)
  // ----------------------------------------------------------------------------
  console.log("Test 6: Execute bulkImportTeachersAction as Admin:");
  const uniqueNip = `1990${Date.now().toString().slice(-6)}`;
  const testTeacherRows = [
    {
      rowNumber: 2,
      nip: uniqueNip,
      fullName: "Test Bulk Guru Automated",
      email: `bulk.guru.${uniqueNip}@smadap.sch.id`,
      password: "Password123!",
      teacherType: "teacher" as const,
      specialization: "wali_kelas" as const,
      phoneNumber: "0812999002",
      raw: {},
    },
  ];

  const resTeacher = await bulkImportTeachersAction(testTeacherRows);
  console.log("  Import Action Result:", resTeacher.success ? "SUCCESS" : "FAILED", "-", resTeacher.message);
  if (resTeacher.data) {
    console.log(`  Summary: Total=${resTeacher.data.total}, Success=${resTeacher.data.successCount}, Failures=${resTeacher.data.failureCount}`);
  }

  if (resTeacher.success && resTeacher.data?.successCount === 1) {
    console.log("  Result: ✅ PASSED (Teacher bulk import action executed)\n");
  } else {
    console.error("  Result: ❌ FAILED:", resTeacher);
    process.exit(1);
  }

  console.log("=============================================");
  console.log("ALL 6 BULK IMPORT TESTS PASSED SUCCESSFULLY!");
  console.log("=============================================");
}

main().catch((err) => {
  console.error("Execution error:", err);
  process.exit(1);
});
