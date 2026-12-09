import React, { useEffect, useState } from "react";
import { Agence } from "../services/agenceService";
import { TypeDocument, getTypesByAgence } from "../services/typeDocumentService";
import { ImportDetail, ImportReport, ImportRow, importConservation } from "../services/dossierService";
import { ParsedSheet, findColumn, normalizeHeader, readSpreadsheet } from "../utils/spreadsheet";

const CHUNK = 2000; // le serveur accepte 5000 lignes par envoi
const MAX_DETAILS = 200;

const apiError = (err: any, fallback: string) => err?.response?.data?.message || fallback;

type ReportWithLocal = ImportReport & { doublons: number };

const emptyReport = (dryRun: boolean): ReportWithLocal => ({ dry_run: dryRun, total: 0, mis_a_jour: 0, inchanges: 0, introuvables: 0, ambigus: 0, invalides: 0, valeurs_ecrasees: 0, details: [], doublons: 0 });

const ConservationImport: React.FC<{ agences: Agence[] }> = ({ agences }) => {
  const [file, setFile] = useState<ParsedSheet | null>(null);
  const [refCol, setRefCol] = useState(-1);
  const [dateCol, setDateCol] = useState(-1);
  const [statutCol, setStatutCol] = useState(-1);
  const [agenceId, setAgenceId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [types, setTypes] = useState<TypeDocument[]>([]);
  const [report, setReport] = useState<ReportWithLocal | null>(null);
  const [busy, setBusy] = useState<"" | "check" | "apply">("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => {
    setTypeId(""); setTypes([]);
    if (!agenceId) return;
    getTypesByAgence(Number(agenceId)).then((response) => setTypes(response.data)).catch(() => setTypes([]));
  }, [agenceId]);

  // Toute modification des réglages invalide la vérification précédente.
  useEffect(() => { setReport(null); setDone(""); }, [refCol, dateCol, statutCol, agenceId, typeId, file]);

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    setError(""); setFile(null);
    try {
      const parsed = await readSpreadsheet(selected);
      const headers = parsed.headers;
      setRefCol(findColumn(headers, /dossier|compte|reference|^ref$/));
      const dates = headers.map((header, index) => ({ index, text: normalizeHeader(header) })).filter((item) => /cloture|solde|remboursementfinal/.test(item.text));
      setDateCol((dates.find((item) => item.text.includes("date")) ?? dates[0])?.index ?? -1);
      setStatutCol(findColumn(headers, /statut|etat|situation/));
      setFile(parsed);
    } catch (err: any) { setError(err?.message || "Fichier illisible."); }
  };

  const buildRows = (): { rows: ImportRow[]; doublons: ImportDetail[] } => {
    const rows: ImportRow[] = [], doublons: ImportDetail[] = [], seen = new Set<string>();
    file!.rows.forEach((cells, index) => {
      const ligne = index + 2; // ligne Excel (l'en-tête est la ligne 1)
      const reference = String(cells[refCol] ?? "").trim();
      const date = dateCol >= 0 ? cells[dateCol] : "";
      const statut = statutCol >= 0 ? cells[statutCol] : "";
      if (!reference && String(date ?? "").trim() === "" && String(statut ?? "").trim() === "") return; // ligne vide
      const key = reference.toLowerCase();
      if (reference && seen.has(key)) { doublons.push({ ligne, reference, resultat: "invalide", raison: "Référence en double dans le fichier (seule la première ligne est prise en compte)." }); return; }
      if (reference) seen.add(key);
      rows.push({ ligne, reference, date_cloture: date as string | number, statut: statut as string | number });
    });
    return { rows, doublons };
  };

  const run = async (dryRun: boolean) => {
    setBusy(dryRun ? "check" : "apply"); setError(""); setDone("");
    try {
      const { rows, doublons } = buildRows();
      if (!rows.length) throw new Error("Aucune ligne exploitable dans le fichier.");
      const total = emptyReport(dryRun);
      total.total = rows.length + doublons.length; total.invalides = doublons.length; total.doublons = doublons.length;
      total.details = doublons.slice(0, MAX_DETAILS);
      for (let start = 0; start < rows.length; start += CHUNK) {
        const part = await importConservation({
          rows: rows.slice(start, start + CHUNK), dry_run: dryRun,
          agence_id: agenceId ? Number(agenceId) : undefined, type_document_id: typeId ? Number(typeId) : undefined,
        });
        total.mis_a_jour += part.mis_a_jour; total.inchanges += part.inchanges; total.introuvables += part.introuvables;
        total.ambigus += part.ambigus; total.invalides += part.invalides; total.valeurs_ecrasees += part.valeurs_ecrasees;
        total.details = [...total.details, ...part.details].slice(0, MAX_DETAILS);
      }
      if (dryRun) setReport(total);
      else { setReport(null); setDone(`✅ Import terminé : ${total.mis_a_jour} dossier${total.mis_a_jour > 1 ? "s" : ""} mis à jour, ${total.inchanges} inchangé${total.inchanges > 1 ? "s" : ""}, ${total.introuvables + total.ambigus + total.invalides} ligne${total.introuvables + total.ambigus + total.invalides > 1 ? "s" : ""} ignorée${total.introuvables + total.ambigus + total.invalides > 1 ? "s" : ""}.`); }
    } catch (err: any) { setError(apiError(err, err?.message || "Import impossible.")); }
    finally { setBusy(""); }
  };

  const columnSelect = (label: string, value: number, onChange: (value: number) => void, optional: boolean) => (
    <div>
      <label className="block font-mono text-xs text-muted mb-1">{label}</label>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} className="ui-field">
        <option value={-1}>{optional ? "(aucune)" : "Choisir…"}</option>
        {file!.headers.map((header, index) => <option key={index} value={index}>{header || `Colonne ${index + 1}`}</option>)}
      </select>
    </div>
  );

  const canCheck = Boolean(file) && refCol >= 0 && (dateCol >= 0 || statutCol >= 0);
  const th = "px-4 py-3 text-left font-mono text-sm font-bold text-primary uppercase";
  const stats: Array<[string, number, string]> = report ? [
    ["À mettre à jour", report.mis_a_jour, "bg-green-50 text-green-700"],
    ["Inchangés", report.inchanges, "bg-surface text-muted"],
    ["Introuvables", report.introuvables, "bg-amber-50 text-amber-700"],
    ["Ambigus", report.ambigus, "bg-amber-50 text-amber-700"],
    ["Invalides", report.invalides, "bg-red-50 text-red-600"],
  ] : [];

  return (
    <div>
      <p className="font-mono text-xs text-muted mb-4">
        Importez un fichier Excel ou CSV (par exemple une extraction du système bancaire) pour renseigner en une fois les dates de clôture et les statuts.
        La première ligne doit contenir les en-têtes. Les dossiers sont retrouvés par leur référence (numéro de dossier ou de compte).
      </p>
      <div className="mb-6">
        <label className="block font-mono text-xs text-muted mb-1">Fichier (.xlsx, .xls, .csv)</label>
        <input type="file" accept=".xlsx,.xls,.csv" onChange={onFile} className="ui-field" />
        {file && <p className="font-mono text-xs text-muted mt-1">{file.name} — {file.rows.length} ligne{file.rows.length > 1 ? "s" : ""} de données</p>}
      </div>

      {file && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            {columnSelect("Colonne de la référence du dossier *", refCol, setRefCol, false)}
            {columnSelect("Colonne de la date de clôture", dateCol, setDateCol, true)}
            {columnSelect("Colonne du statut du prêt", statutCol, setStatutCol, true)}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2">
            <div>
              <label className="block font-mono text-xs text-muted mb-1">Limiter à un service producteur (optionnel)</label>
              <select value={agenceId} onChange={(e) => setAgenceId(e.target.value)} className="ui-field">
                <option value="">Tous les services</option>
                {agences.map((agence) => <option key={agence.id} value={agence.id}>{agence.nom}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-mono text-xs text-muted mb-1">Limiter à un type de document (optionnel)</label>
              <select value={typeId} onChange={(e) => setTypeId(e.target.value)} disabled={!agenceId} className="ui-field">
                <option value="">Tous les types</option>
                {types.map((type) => <option key={type.id} value={type.id}>{type.nom}</option>)}
              </select>
            </div>
          </div>
          <p className="font-mono text-xs text-muted mb-4">Choisissez au moins la colonne de la référence et celle de la date ou du statut. Si une même référence existe dans plusieurs services, limitez l'import à un service.</p>
          <button type="button" onClick={() => run(true)} disabled={!canCheck || busy !== ""} className="ui-button ui-button-secondary ui-button-sm">{busy === "check" ? "Vérification…" : "1. Vérifier (aucune modification)"}</button>
        </>
      )}

      {error && <div className="mt-4 bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded font-mono text-sm">⚠ {error}</div>}
      {done && <div className="mt-4 bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded font-mono text-sm">{done}</div>}

      {report && (
        <div className="mt-6">
          <p className="font-mono text-xs text-muted mb-3">{report.total} ligne{report.total > 1 ? "s" : ""} lue{report.total > 1 ? "s" : ""}. Rien n'a encore été modifié.</p>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
            {stats.map(([label, count, color]) => <div key={label} className={`rounded px-4 py-3 ${color}`}><p className="font-mono text-xs uppercase">{label}</p><p className="text-xl font-bold">{count}</p></div>)}
          </div>
          {report.valeurs_ecrasees > 0 && <div className="mb-4 bg-amber-50 border border-amber-200 text-amber-700 px-4 py-3 rounded font-mono text-sm">⚠ {report.valeurs_ecrasees} date{report.valeurs_ecrasees > 1 ? "s" : ""} de clôture déjà renseignée{report.valeurs_ecrasees > 1 ? "s" : ""} sera{report.valeurs_ecrasees > 1 ? "ont" : ""} remplacée{report.valeurs_ecrasees > 1 ? "s" : ""} par celle du fichier, y compris les saisies manuelles.</div>}
          {report.details.length > 0 && (
            <div className="overflow-x-auto mb-4 max-h-80 overflow-y-auto border border-border rounded"><table className="w-full text-sm">
              <thead><tr className="bg-surface border-b border-border"><th className={th}>Ligne</th><th className={th}>Référence</th><th className={th}>Résultat</th><th className={th}>Détail</th></tr></thead>
              <tbody>{report.details.map((detail, index) => (
                <tr key={`${detail.ligne}-${index}`} className="border-b border-border">
                  <td className="px-4 py-2 font-mono text-xs">{detail.ligne}</td>
                  <td className="px-4 py-2">{detail.reference || "—"}</td>
                  <td className="px-4 py-2 font-mono text-xs">{detail.resultat}</td>
                  <td className="px-4 py-2 text-xs">{detail.raison}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          {report.invalides + report.introuvables + report.ambigus > report.details.length && <p className="font-mono text-xs text-muted mb-4">Seules les {report.details.length} premières lignes ignorées sont listées.</p>}
          <button type="button" onClick={() => run(false)} disabled={busy !== "" || report.mis_a_jour === 0} className="ui-button ui-button-primary ui-button-sm">
            {busy === "apply" ? "Import en cours…" : `2. Appliquer (${report.mis_a_jour} dossier${report.mis_a_jour > 1 ? "s" : ""})`}
          </button>
          {report.mis_a_jour === 0 && <p className="font-mono text-xs text-muted mt-2">Aucun dossier à mettre à jour : corrigez le fichier ou les colonnes choisies.</p>}
        </div>
      )}
    </div>
  );
};

export default ConservationImport;
