import React, { useEffect, useState } from "react";
import { Agence } from "../services/agenceService";
import { TypeDocument, getTypesByAgence } from "../services/typeDocumentService";
import { ControleReport, controleDossiers } from "../services/dossierService";
import { ParsedSheet, findColumn, readSpreadsheet } from "../utils/spreadsheet";

const apiError = (err: any, fallback: string) => err?.response?.data?.message || fallback;
const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;

const downloadCsv = (filename: string, header: string[], lines: unknown[][]) => {
  const content = [header, ...lines].map((line) => line.map(csvCell).join(";")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8" }));
  link.download = filename; link.click();
  URL.revokeObjectURL(link.href);
};

const ControleDossiers: React.FC<{ agences: Agence[] }> = ({ agences }) => {
  const [file, setFile] = useState<ParsedSheet | null>(null);
  const [refCol, setRefCol] = useState(-1);
  const [agenceId, setAgenceId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [types, setTypes] = useState<TypeDocument[]>([]);
  const [report, setReport] = useState<ControleReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setTypeId(""); setTypes([]);
    if (!agenceId) return;
    getTypesByAgence(Number(agenceId)).then((response) => setTypes(response.data)).catch(() => setTypes([]));
  }, [agenceId]);

  useEffect(() => { setReport(null); }, [file, refCol, agenceId, typeId]);

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    setError(""); setFile(null);
    try {
      const parsed = await readSpreadsheet(selected);
      setRefCol(findColumn(parsed.headers, /dossier|compte|reference|^ref$/));
      setFile(parsed);
    } catch (err: any) { setError(err?.message || "Fichier illisible."); }
  };

  const compare = async () => {
    setBusy(true); setError("");
    try {
      const references = file!.rows.map((cells) => String(cells[refCol] ?? "").trim()).filter(Boolean);
      if (!references.length) throw new Error("La colonne choisie ne contient aucune référence.");
      setReport(await controleDossiers({ references, agence_id: Number(agenceId), type_document_id: typeId ? Number(typeId) : undefined }));
    } catch (err: any) { setError(apiError(err, err?.message || "Contrôle impossible.")); }
    finally { setBusy(false); }
  };

  const th = "px-4 py-3 text-left font-mono text-sm font-bold text-primary uppercase";
  const truncated = (total: number, shown: number) => total > shown && <p className="font-mono text-xs text-muted mt-2">Seuls les {shown} premiers sont affichés et exportés.</p>;

  return (
    <div>
      <p className="font-mono text-xs text-muted mb-4">
        Comparez une liste de dossiers (extraction du système bancaire, inventaire…) avec les dossiers déjà chargés pour un service producteur.
        Les dossiers sont comparés par leur référence ; rien n'est modifié.
      </p>
      <div className="mb-6">
        <label className="block font-mono text-xs text-muted mb-1">Fichier (.xlsx, .xls, .csv) — en-têtes en première ligne</label>
        <input type="file" accept=".xlsx,.xls,.csv" onChange={onFile} className="ui-field" />
        {file && <p className="font-mono text-xs text-muted mt-1">{file.name} — {file.rows.length} ligne{file.rows.length > 1 ? "s" : ""} de données</p>}
      </div>

      {file && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label className="block font-mono text-xs text-muted mb-1">Colonne de la référence du dossier *</label>
              <select value={refCol} onChange={(e) => setRefCol(Number(e.target.value))} className="ui-field">
                <option value={-1}>Choisir…</option>
                {file.headers.map((header, index) => <option key={index} value={index}>{header || `Colonne ${index + 1}`}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-mono text-xs text-muted mb-1">Service producteur *</label>
              <select value={agenceId} onChange={(e) => setAgenceId(e.target.value)} className="ui-field">
                <option value="">Choisir…</option>
                {agences.map((agence) => <option key={agence.id} value={agence.id}>{agence.nom}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-mono text-xs text-muted mb-1">Type de document (optionnel)</label>
              <select value={typeId} onChange={(e) => setTypeId(e.target.value)} disabled={!agenceId} className="ui-field">
                <option value="">Tous les types</option>
                {types.map((type) => <option key={type.id} value={type.id}>{type.nom}</option>)}
              </select>
            </div>
          </div>
          <button type="button" onClick={compare} disabled={busy || refCol < 0 || !agenceId} className="ui-button ui-button-primary ui-button-sm">{busy ? "Comparaison…" : "Comparer"}</button>
        </>
      )}

      {error && <div className="mt-4 bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded font-mono text-sm">⚠ {error}</div>}

      {report && (
        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {([
              ["Dans le fichier", report.fichier_total, "bg-surface text-muted"],
              ["Chargés en base", report.base_total, "bg-surface text-muted"],
              ["Présents des deux côtés", report.presents, "bg-green-50 text-green-700"],
              ["Écarts", report.manquants_en_base.total + report.absents_du_fichier.total, report.manquants_en_base.total + report.absents_du_fichier.total ? "bg-amber-50 text-amber-700" : "bg-green-50 text-green-700"],
            ] as Array<[string, number, string]>).map(([label, count, color]) => (
              <div key={label} className={`rounded px-4 py-3 ${color}`}><p className="font-mono text-xs uppercase">{label}</p><p className="text-xl font-bold">{count}</p></div>
            ))}
          </div>
          {report.base_sans_reference > 0 && <div className="bg-amber-50 border border-amber-200 text-amber-700 px-4 py-3 rounded font-mono text-sm">⚠ {report.base_sans_reference} dossier{report.base_sans_reference > 1 ? "s" : ""} chargé{report.base_sans_reference > 1 ? "s" : ""} sans référence reconnue ne {report.base_sans_reference > 1 ? "peuvent" : "peut"} pas être comparé{report.base_sans_reference > 1 ? "s" : ""}.</div>}

          <section>
            <div className="flex items-center justify-between gap-4 mb-2">
              <div>
                <h3 className="font-bold text-primary">Dans le fichier mais pas en base ({report.manquants_en_base.total})</h3>
                <p className="font-mono text-xs text-muted">Dossiers attendus qui n'ont pas été chargés pour ce service : à charger ou à retrouver.</p>
              </div>
              <button type="button" disabled={!report.manquants_en_base.items.length} onClick={() => downloadCsv("dossiers-manquants-en-base.csv", ["Référence"], report.manquants_en_base.items.map((reference) => [reference]))} className="ui-button ui-button-secondary ui-button-sm">⬇ CSV</button>
            </div>
            {report.manquants_en_base.items.length === 0 ? <p className="font-mono text-xs text-muted py-3">Aucun écart.</p> : (
              <div className="max-h-72 overflow-y-auto border border-border rounded"><table className="w-full text-sm">
                <thead><tr className="bg-surface border-b border-border"><th className={th}>Référence</th></tr></thead>
                <tbody>{report.manquants_en_base.items.map((reference) => <tr key={reference} className="border-b border-border"><td className="px-4 py-2">{reference}</td></tr>)}</tbody>
              </table></div>
            )}
            {truncated(report.manquants_en_base.total, report.manquants_en_base.items.length)}
          </section>

          <section>
            <div className="flex items-center justify-between gap-4 mb-2">
              <div>
                <h3 className="font-bold text-primary">En base mais pas dans le fichier ({report.absents_du_fichier.total})</h3>
                <p className="font-mono text-xs text-muted">Dossiers chargés qui ne figurent pas dans le fichier : hors période, ou fichier incomplet.</p>
              </div>
              <button type="button" disabled={!report.absents_du_fichier.items.length} onClick={() => downloadCsv("dossiers-absents-du-fichier.csv", ["Référence", "Boîte", "Client"], report.absents_du_fichier.items.map((item) => [item.reference, item.numero_boite, item.client]))} className="ui-button ui-button-secondary ui-button-sm">⬇ CSV</button>
            </div>
            {report.absents_du_fichier.items.length === 0 ? <p className="font-mono text-xs text-muted py-3">Aucun écart.</p> : (
              <div className="max-h-72 overflow-y-auto border border-border rounded"><table className="w-full text-sm">
                <thead><tr className="bg-surface border-b border-border"><th className={th}>Référence</th><th className={th}>Boîte</th><th className={th}>Client</th></tr></thead>
                <tbody>{report.absents_du_fichier.items.map((item) => <tr key={`${item.numero_boite}-${item.reference}`} className="border-b border-border"><td className="px-4 py-2">{item.reference}</td><td className="px-4 py-2 font-mono text-xs">{item.numero_boite}</td><td className="px-4 py-2">{item.client ?? "—"}</td></tr>)}</tbody>
              </table></div>
            )}
            {truncated(report.absents_du_fichier.total, report.absents_du_fichier.items.length)}
          </section>
        </div>
      )}
    </div>
  );
};

export default ControleDossiers;
