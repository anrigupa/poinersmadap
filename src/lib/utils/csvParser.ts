/**
 * Universal CSV Parser and Normalizer for Bulk Account Imports.
 * Handles quoted cells, commas/semicolons, CRLF/LF line breaks, BOM markers,
 * and multi-language header aliases (ID/EN).
 */

export interface ParsedCSV {
  headers: string[];
  rawRows: Record<string, string>[];
}

export interface BulkStudentRow {
  rowNumber: number;
  nis: string;
  nisn: string;
  fullName: string;
  className: string;
  gender: "L" | "P";
  parentName: string;
  parentPhone: string;
  email: string;
  password?: string;
  raw: Record<string, string>;
}

export interface BulkTeacherRow {
  rowNumber: number;
  nip: string;
  fullName: string;
  email: string;
  password?: string;
  teacherType: "teacher" | "counselor";
  specialization: "guru_piket" | "wali_kelas" | "guru_bk" | "guru_mapel";
  phoneNumber: string;
  assignedClass?: string;
  raw: Record<string, string>;
}

export interface RowValidationError {
  rowNumber: number;
  identifier: string;
  name: string;
  field: string;
  message: string;
}

/**
 * Parses raw CSV text into an array of key-value objects.
 */
export function parseCSV(content: string): ParsedCSV {
  if (!content || !content.trim()) {
    return { headers: [], rawRows: [] };
  }

  // 1. Strip UTF-8 BOM if present
  let text = content;
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  // 2. Normalize line endings to \n
  text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // 3. Auto-detect delimiter: check first line for comma vs semicolon vs tab
  const firstLine = text.split("\n")[0] || "";
  let delimiter = ",";
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;

  if (semicolonCount > commaCount && semicolonCount > tabCount) {
    delimiter = ";";
  } else if (tabCount > commaCount && tabCount > semicolonCount) {
    delimiter = "\t";
  }

  // 4. Tokenize CSV considering quotes
  const lines: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          // Escaped quote ("")
          currentField += '"';
          i++; // skip next quote
        } else {
          // Closing quote
          inQuotes = false;
        }
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === delimiter) {
        currentRow.push(currentField.trim());
        currentField = "";
      } else if (char === "\n") {
        currentRow.push(currentField.trim());
        if (currentRow.some((f) => f.length > 0)) {
          lines.push(currentRow);
        }
        currentRow = [];
        currentField = "";
      } else {
        currentField += char;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((f) => f.length > 0)) {
      lines.push(currentRow);
    }
  }

  if (lines.length === 0) {
    return { headers: [], rawRows: [] };
  }

  // 5. Clean headers
  const rawHeaders = lines[0].map((h) =>
    h
      .toLowerCase()
      .trim()
      .replace(/^["']|["']$/g, "")
      .replace(/[\s\-_]+/g, "_")
  );

  const rawRows: Record<string, string>[] = [];
  for (let r = 1; r < lines.length; r++) {
    const rowData = lines[r];
    // Skip empty lines
    if (rowData.length === 1 && !rowData[0]) continue;

    const rowObj: Record<string, string> = {};
    for (let c = 0; c < rawHeaders.length; c++) {
      const header = rawHeaders[c];
      const val = rowData[c] !== undefined ? rowData[c].replace(/^["']|["']$/g, "").trim() : "";
      if (header) {
        rowObj[header] = val;
      }
    }
    rawRows.push(rowObj);
  }

  return { headers: rawHeaders, rawRows };
}

/**
 * Normalizes student field aliases
 */
function getStudentFieldValue(row: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null && row[k].trim() !== "") {
      return row[k].trim();
    }
  }
  return "";
}

/**
 * Parses and validates student rows from CSV
 */
export function parseAndValidateStudentRows(rawRows: Record<string, string>[]): {
  validRows: BulkStudentRow[];
  errors: RowValidationError[];
} {
  const validRows: BulkStudentRow[] = [];
  const errors: RowValidationError[] = [];

  const seenNis = new Set<string>();
  const seenNisn = new Set<string>();
  const seenEmail = new Set<string>();

  rawRows.forEach((row, idx) => {
    const rowNum = idx + 2; // +1 for 0-index, +1 for header line

    const nis = getStudentFieldValue(row, ["nis", "nomor_induk_siswa"]);
    const nisn = getStudentFieldValue(row, ["nisn", "nomor_induk_siswa_nasional"]);
    const fullName = getStudentFieldValue(row, [
      "full_name",
      "nama_lengkap",
      "nama",
      "name",
      "student_name",
    ]);
    const className = getStudentFieldValue(row, [
      "class_name",
      "kelas",
      "rombel",
      "class",
      "tingkat_kelas",
    ]);
    const rawGender = getStudentFieldValue(row, [
      "gender",
      "jenis_kelamin",
      "jk",
      "sex",
    ]).toUpperCase();
    const parentName = getStudentFieldValue(row, [
      "parent_name",
      "nama_orang_tua",
      "nama_wali",
      "wali",
      "orang_tua",
    ]);
    const parentPhone = getStudentFieldValue(row, [
      "parent_phone",
      "no_hp_orang_tua",
      "nomor_hp_orang_tua",
      "telepon_wali",
      "hp_wali",
    ]);
    const email = getStudentFieldValue(row, ["email", "surel", "alamat_email"]);
    const password = getStudentFieldValue(row, ["password", "kata_sandi", "temp_password"]);

    // 1. Required NIS
    if (!nis) {
      errors.push({
        rowNumber: rowNum,
        identifier: nis || `Baris ${rowNum}`,
        name: fullName || "-",
        field: "nis",
        message: "NIS wajib diisi.",
      });
      return;
    }

    // 2. Duplicate NIS in CSV
    if (seenNis.has(nis)) {
      errors.push({
        rowNumber: rowNum,
        identifier: nis,
        name: fullName || "-",
        field: "nis",
        message: `Duplikasi NIS "${nis}" ditemukan di dalam file CSV.`,
      });
      return;
    }
    seenNis.add(nis);

    // 3. Duplicate NISN in CSV (if provided)
    if (nisn) {
      if (seenNisn.has(nisn)) {
        errors.push({
          rowNumber: rowNum,
          identifier: nis,
          name: fullName || "-",
          field: "nisn",
          message: `Duplikasi NISN "${nisn}" ditemukan di dalam file CSV.`,
        });
        return;
      }
      seenNisn.add(nisn);
    }

    // 4. Required Full Name
    if (!fullName || fullName.length < 2) {
      errors.push({
        rowNumber: rowNum,
        identifier: nis,
        name: fullName || "-",
        field: "full_name",
        message: "Nama lengkap wajib diisi (minimal 2 karakter).",
      });
      return;
    }

    // 5. Required Class Name
    if (!className) {
      errors.push({
        rowNumber: rowNum,
        identifier: nis,
        name: fullName,
        field: "class_name",
        message: "Kelas / rombel wajib diisi.",
      });
      return;
    }

    // 6. Gender normalization
    let gender: "L" | "P" = "L";
    if (rawGender === "P" || rawGender === "PEREMPUAN" || rawGender === "FEMALE" || rawGender === "W") {
      gender = "P";
    } else if (rawGender === "L" || rawGender === "LAKI-LAKI" || rawGender === "LAKI_LAKI" || rawGender === "MALE" || rawGender === "M") {
      gender = "L";
    } else if (!rawGender) {
      gender = "L"; // default
    } else {
      errors.push({
        rowNumber: rowNum,
        identifier: nis,
        name: fullName,
        field: "gender",
        message: `Format jenis kelamin tidak valid ("${rawGender}"). Gunakan L atau P.`,
      });
      return;
    }

    // 7. Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const finalEmail = email || `siswa.${nis}@smadap.sch.id`;

    if (!emailRegex.test(finalEmail)) {
      errors.push({
        rowNumber: rowNum,
        identifier: nis,
        name: fullName,
        field: "email",
        message: `Format email "${finalEmail}" tidak valid.`,
      });
      return;
    }

    if (seenEmail.has(finalEmail.toLowerCase())) {
      errors.push({
        rowNumber: rowNum,
        identifier: nis,
        name: fullName,
        field: "email",
        message: `Duplikasi email "${finalEmail}" ditemukan di dalam file CSV.`,
      });
      return;
    }
    seenEmail.add(finalEmail.toLowerCase());

    // 8. Password rule
    const finalPassword = password && password.length >= 6 ? password : `Siswa${nis}!`;

    validRows.push({
      rowNumber: rowNum,
      nis,
      nisn: nisn || "",
      fullName,
      className,
      gender,
      parentName: parentName || "",
      parentPhone: parentPhone || "",
      email: finalEmail,
      password: finalPassword,
      raw: row,
    });
  });

  return { validRows, errors };
}

/**
 * Normalizes teacher field aliases
 */
function getTeacherFieldValue(row: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null && row[k].trim() !== "") {
      return row[k].trim();
    }
  }
  return "";
}

/**
 * Parses and validates teacher rows from CSV
 */
export function parseAndValidateTeacherRows(rawRows: Record<string, string>[]): {
  validRows: BulkTeacherRow[];
  errors: RowValidationError[];
} {
  const validRows: BulkTeacherRow[] = [];
  const errors: RowValidationError[] = [];

  const seenNip = new Set<string>();
  const seenEmail = new Set<string>();

  rawRows.forEach((row, idx) => {
    const rowNum = idx + 2;

    const nip = getTeacherFieldValue(row, ["nip", "nomor_induk_pegawai", "nik"]);
    const fullName = getTeacherFieldValue(row, [
      "full_name",
      "nama_lengkap",
      "nama",
      "name",
      "teacher_name",
    ]);
    const email = getTeacherFieldValue(row, ["email", "surel", "alamat_email"]);
    const password = getTeacherFieldValue(row, ["password", "kata_sandi", "temp_password"]);
    const rawType = getTeacherFieldValue(row, [
      "teacher_type",
      "tipe_guru",
      "role_guru",
      "type",
    ]).toLowerCase();
    const rawSpec = getTeacherFieldValue(row, [
      "specialization",
      "spesialisasi",
      "tugas",
      "jabatan",
    ]).toLowerCase();
    const phoneNumber = getTeacherFieldValue(row, [
      "phone_number",
      "nomor_hp",
      "no_hp",
      "telepon",
      "phone",
    ]);
    const assignedClass = getTeacherFieldValue(row, [
      "assigned_class",
      "kelas_binaan",
      "wali_kelas",
      "kelas",
    ]);

    // 1. Required NIP
    if (!nip) {
      errors.push({
        rowNumber: rowNum,
        identifier: `Baris ${rowNum}`,
        name: fullName || "-",
        field: "nip",
        message: "NIP wajib diisi.",
      });
      return;
    }

    if (seenNip.has(nip)) {
      errors.push({
        rowNumber: rowNum,
        identifier: nip,
        name: fullName || "-",
        field: "nip",
        message: `Duplikasi NIP "${nip}" ditemukan di dalam file CSV.`,
      });
      return;
    }
    seenNip.add(nip);

    // 2. Required Full Name
    if (!fullName || fullName.length < 2) {
      errors.push({
        rowNumber: rowNum,
        identifier: nip,
        name: fullName || "-",
        field: "full_name",
        message: "Nama lengkap wajib diisi (minimal 2 karakter).",
      });
      return;
    }

    // 3. Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email) {
      errors.push({
        rowNumber: rowNum,
        identifier: nip,
        name: fullName,
        field: "email",
        message: "Email guru wajib diisi.",
      });
      return;
    }

    if (!emailRegex.test(email)) {
      errors.push({
        rowNumber: rowNum,
        identifier: nip,
        name: fullName,
        field: "email",
        message: `Format email "${email}" tidak valid.`,
      });
      return;
    }

    if (seenEmail.has(email.toLowerCase())) {
      errors.push({
        rowNumber: rowNum,
        identifier: nip,
        name: fullName,
        field: "email",
        message: `Duplikasi email "${email}" ditemukan di dalam file CSV.`,
      });
      return;
    }
    seenEmail.add(email.toLowerCase());

    // 4. Teacher Type & Specialization normalization
    let teacherType: "teacher" | "counselor" = "teacher";
    let specialization: "guru_piket" | "wali_kelas" | "guru_bk" | "guru_mapel" = "guru_mapel";

    if (rawType.includes("counselor") || rawType.includes("bk") || rawSpec.includes("bk")) {
      teacherType = "counselor";
      specialization = "guru_bk";
    } else if (rawSpec.includes("wali") || assignedClass) {
      specialization = "wali_kelas";
    } else if (rawSpec.includes("piket")) {
      specialization = "guru_piket";
    } else {
      specialization = "guru_mapel";
    }

    // 5. Password rule
    const finalPassword =
      password && password.length >= 6 ? password : `Guru${nip.slice(-4) || "123"}!`;

    validRows.push({
      rowNumber: rowNum,
      nip,
      fullName,
      email: email.toLowerCase(),
      password: finalPassword,
      teacherType,
      specialization,
      phoneNumber: phoneNumber || "",
      assignedClass: assignedClass || undefined,
      raw: row,
    });
  });

  return { validRows, errors };
}
