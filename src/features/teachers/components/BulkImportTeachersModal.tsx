"use client";

import { useState, useTransition, useRef } from "react";
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  RefreshCw,
  Users,
  Check,
} from "lucide-react";
import {
  parseCSV,
  parseAndValidateTeacherRows,
  BulkTeacherRow,
  RowValidationError,
} from "@/lib/utils/csvParser";
import {
  bulkImportTeachersAction,
  BulkImportTeachersResult,
} from "@/features/teachers/actions";

interface BulkImportTeachersModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function BulkImportTeachersModal({
  isOpen,
  onClose,
  onSuccess,
}: BulkImportTeachersModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [validRows, setValidRows] = useState<BulkTeacherRow[]>([]);
  const [validationErrors, setValidationErrors] = useState<RowValidationError[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  // Import execution state
  const [isImporting, startImportTransition] = useTransition();
  const [importResult, setImportResult] = useState<BulkImportTeachersResult | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleReset = () => {
    setFile(null);
    setValidRows([]);
    setValidationErrors([]);
    setParseError(null);
    setImportResult(null);
    setServerError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;
    processSelectedFile(selectedFile);
  };

  const processSelectedFile = (selectedFile: File) => {
    setFile(selectedFile);
    setIsParsing(true);
    setParseError(null);
    setImportResult(null);
    setServerError(null);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target?.result as string;
        const { rawRows } = parseCSV(text);

        if (rawRows.length === 0) {
          setParseError("File CSV kosong atau tidak memiliki baris data yang valid.");
          setValidRows([]);
          setValidationErrors([]);
          setIsParsing(false);
          return;
        }

        const { validRows: vRows, errors } = parseAndValidateTeacherRows(rawRows);
        setValidRows(vRows);
        setValidationErrors(errors);
      } catch (err: any) {
        setParseError(`Gagal membaca file CSV guru: ${err.message}`);
      } finally {
        setIsParsing(false);
      }
    };
    reader.onerror = () => {
      setParseError("Terjadi kesalahan saat membaca file dari komputer Anda.");
      setIsParsing(false);
    };
    reader.readAsText(selectedFile);
  };

  const handleExecuteImport = () => {
    if (validRows.length === 0) return;

    setServerError(null);
    startImportTransition(async () => {
      try {
        const res = await bulkImportTeachersAction(validRows);
        if (res.success && res.data) {
          setImportResult(res.data);
          onSuccess();
        } else {
          setServerError(res.message || "Gagal memproses import massal data guru.");
          if (res.data) {
            setImportResult(res.data);
          }
        }
      } catch (err: any) {
        setServerError(err.message || "Terjadi kesalahan pada server saat import data guru.");
      }
    });
  };

  const totalParsed = validRows.length + validationErrors.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl border border-slate-100 my-8 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-blue-50/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Import Massal Data Guru &amp; Tenaga Pendidik (CSV)
              </h3>
              <p className="text-xs text-slate-500">
                Tambah akun guru, spesialisasi, dan otorisasi login Supabase Auth massal
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              handleReset();
              onClose();
            }}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition"
            aria-label="Tutup Modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5">
          {/* STEP 1: Upload View (When no file or before import completed) */}
          {!importResult && (
            <>
              {/* Template Download Banner */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700">
                <div className="flex items-start gap-2.5">
                  <FileSpreadsheet className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-slate-900">Format Kolom CSV Guru:</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                      nip, full_name, email, password, teacher_type, specialization, phone_number
                    </div>
                  </div>
                </div>
                <a
                  href="/templates/teachers_import_template.csv"
                  download="teachers_import_template.csv"
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 font-bold text-blue-700 transition flex items-center justify-center gap-1.5 shrink-0 shadow-2xs"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh Template CSV</span>
                </a>
              </div>

              {/* Upload Dropzone */}
              {!file ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/20 rounded-2xl p-8 text-center cursor-pointer transition flex flex-col items-center justify-center gap-2 group"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center group-hover:scale-105 transition">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div className="text-sm font-bold text-slate-800">
                    Pilih file CSV Guru untuk diimpor
                  </div>
                  <div className="text-xs text-slate-400 max-w-sm">
                    Klik atau seret file CSV dari komputer Anda. Delimiter koma (,) dan titik koma (;) didukung.
                  </div>
                </div>
              ) : (
                /* STEP 2: File Preview & Validation Summary */
                <div className="space-y-4">
                  {/* Summary Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl">
                    <div className="flex items-center gap-2.5">
                      <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                      <div>
                        <div className="text-xs font-bold text-slate-900 truncate max-w-xs">
                          {file.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {(file.size / 1024).toFixed(1)} KB • Total {totalParsed} Baris Terdeteksi
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleReset}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 text-xs font-semibold transition"
                      >
                        Ganti File
                      </button>
                    </div>
                  </div>

                  {/* Parsing State */}
                  {isParsing && (
                    <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                      <span>Memvalidasi baris data guru...</span>
                    </div>
                  )}

                  {/* Parse Error Banner */}
                  {parseError && (
                    <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{parseError}</span>
                    </div>
                  )}

                  {/* Validation Counters */}
                  {!isParsing && !parseError && (
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                        <div className="text-lg font-black text-slate-800 font-mono">
                          {totalParsed}
                        </div>
                        <div className="text-[11px] text-slate-500 font-medium">Total Baris</div>
                      </div>

                      <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-center">
                        <div className="text-lg font-black text-emerald-800 font-mono">
                          {validRows.length}
                        </div>
                        <div className="text-[11px] text-emerald-700 font-semibold">Siap Diimpor</div>
                      </div>

                      <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-center">
                        <div className="text-lg font-black text-rose-800 font-mono">
                          {validationErrors.length}
                        </div>
                        <div className="text-[11px] text-rose-700 font-semibold">Tidak Valid / Ditolak</div>
                      </div>
                    </div>
                  )}

                  {/* Error List Preview if Any */}
                  {validationErrors.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                        <span>Rincian Kesalahan Validasi ({validationErrors.length} Baris):</span>
                      </div>
                      <div className="max-h-36 overflow-y-auto border border-rose-200 bg-rose-50/50 rounded-xl p-2.5 space-y-1.5 text-[11px]">
                        {validationErrors.map((err, i) => (
                          <div key={i} className="flex items-start gap-2 text-rose-800">
                            <span className="font-bold text-rose-950 shrink-0">
                              Baris {err.rowNumber} [{err.identifier}]:
                            </span>
                            <span>{err.message}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Preview Table of Valid Rows */}
                  {validRows.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-slate-800 flex items-center justify-between">
                        <span>Pratinjau Data Guru ({Math.min(validRows.length, 5)} dari {validRows.length}):</span>
                        <span className="text-[11px] text-emerald-700 font-semibold">
                          Akun Auth &amp; Profil akan dibuat otomatis
                        </span>
                      </div>
                      <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl overflow-hidden">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                            <tr>
                              <th className="p-2 pl-3">NIP</th>
                              <th className="p-2">Nama Lengkap</th>
                              <th className="p-2">Email</th>
                              <th className="p-2">Tipe Guru</th>
                              <th className="p-2 pr-3">Spesialisasi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-slate-800">
                            {validRows.slice(0, 5).map((row, i) => (
                              <tr key={i} className="hover:bg-slate-50">
                                <td className="p-2 pl-3 font-mono font-bold text-blue-700">
                                  {row.nip}
                                </td>
                                <td className="p-2 font-medium">{row.fullName}</td>
                                <td className="p-2 font-mono text-[11px] text-slate-500">
                                  {row.email}
                                </td>
                                <td className="p-2">
                                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-bold uppercase text-slate-700">
                                    {row.teacherType}
                                  </span>
                                </td>
                                <td className="p-2 pr-3 font-medium text-slate-700">
                                  {row.specialization}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {serverError && (
                    <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{serverError}</span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* STEP 3: Result Summary (After Import Execution) */}
          {importResult && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-bold text-emerald-950">
                    Proses Import Massal Guru Selesai!
                  </h4>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    Akun Supabase Auth dan profil tenaga pendidik telah berhasil dibuat.
                  </p>
                </div>
              </div>

              {/* Metric Counters */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                  <div className="text-lg font-black text-slate-900 font-mono">
                    {importResult.total}
                  </div>
                  <div className="text-[11px] text-slate-500">Total Diproses</div>
                </div>

                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-center">
                  <div className="text-lg font-black text-emerald-700 font-mono">
                    {importResult.successCount}
                  </div>
                  <div className="text-[11px] text-emerald-700 font-semibold">Berhasil Dibuat</div>
                </div>

                <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-center">
                  <div className="text-lg font-black text-rose-700 font-mono">
                    {importResult.failureCount}
                  </div>
                  <div className="text-[11px] text-rose-700 font-semibold">Gagal</div>
                </div>
              </div>

              {/* Failure Error Log if Any */}
              {importResult.errors.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    <span>Daftar Guru yang Gagal Diimpor:</span>
                  </div>
                  <div className="max-h-40 overflow-y-auto border border-rose-200 bg-rose-50/50 rounded-xl p-3 space-y-1 text-xs">
                    {importResult.errors.map((err, i) => (
                      <div key={i} className="flex items-start gap-2 text-rose-800 text-[11px]">
                        <span className="font-bold text-rose-950 shrink-0">
                          Baris {err.rowNumber} ({err.identifier} - {err.name}):
                        </span>
                        <span>{err.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-100 bg-slate-50/50">
          {!importResult ? (
            <>
              <button
                type="button"
                onClick={() => {
                  handleReset();
                  onClose();
                }}
                disabled={isImporting}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold transition"
              >
                Batal
              </button>

              <button
                type="button"
                onClick={handleExecuteImport}
                disabled={validRows.length === 0 || isImporting || isParsing}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-xs transition shadow-xs flex items-center gap-2 cursor-pointer"
              >
                {isImporting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Mengimpor Data ({validRows.length} Guru)...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Mulai Import ({validRows.length} Guru)</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                handleReset();
                onClose();
              }}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition shadow-xs"
            >
              Tutup &amp; Selesai
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
