import * as XLSX from "xlsx";

export interface ParsedSheet {
  name: string;
  headers: string[];
  rows: unknown[][]; // lignes de données ; la ligne Excel d'une entrée est son index + 2
}

export const normalizeHeader = (value: unknown) =>
  String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export const findColumn = (headers: string[], pattern: RegExp) =>
  headers.findIndex((header) => pattern.test(normalizeHeader(header)));

// Lit la première feuille d'un fichier Excel ou CSV : en-têtes en première ligne, valeurs brutes
// (les dates Excel restent des numéros de série, que le serveur sait convertir).
export async function readSpreadsheet(file: File): Promise<ParsedSheet> {
  const buffer = await file.arrayBuffer();
  let workbook: XLSX.WorkBook;
  if (/\.csv$/i.test(file.name)) {
    // Lecture explicite du texte : UTF-8, sinon Windows-1252 (export « CSV » d'Excel en français).
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
    catch { text = new TextDecoder("windows-1252").decode(buffer); }
    workbook = XLSX.read(text.replace(/^\uFEFF/, ""), { type: "string", raw: true });
  } else {
    workbook = XLSX.read(buffer, { type: "array", raw: true, cellDates: false });
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", blankrows: false, raw: true });
  if (matrix.length < 2) throw new Error("Le fichier doit contenir une ligne d'en-têtes puis au moins une ligne de données.");
  return {
    name: file.name,
    headers: (matrix[0] as unknown[]).map((cell) => String(cell ?? "").trim()),
    rows: matrix.slice(1) as unknown[][],
  };
}
