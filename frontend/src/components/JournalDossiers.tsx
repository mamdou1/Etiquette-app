import React, { useEffect, useRef, useState } from "react";
import { Agence } from "../services/agenceService";
import { JournalEntry, STATUTS_PRET, StatutPret, getJournal } from "../services/dossierService";

const PAGE_SIZE = 50;

const statutLabel = (value: StatutPret | null) => STATUTS_PRET.find((item) => item.value === value)?.label ?? "—";
const formatDay = (value: string | null) => (value ? new Date(`${value}T00:00:00`).toLocaleDateString("fr-FR") : "—");
const formatStamp = (value: string) => new Date(value.replace(" ", "T")).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

const changes = (entry: JournalEntry) => {
  const parts: string[] = [];
  if (entry.ancien_statut !== entry.nouveau_statut) parts.push(`Statut : ${statutLabel(entry.ancien_statut)} → ${statutLabel(entry.nouveau_statut)}`);
  if (entry.ancienne_date !== entry.nouvelle_date) parts.push(`Clôture : ${formatDay(entry.ancienne_date)} → ${formatDay(entry.nouvelle_date)}`);
  return parts;
};

const JournalDossiers: React.FC<{ agences: Agence[] }> = ({ agences }) => {
  const [agenceId, setAgenceId] = useState("");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<{ total: number; items: JournalEntry[] }>({ total: 0, items: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  useEffect(() => { const timer = setTimeout(() => setDebounced(query.trim()), 350); return () => clearTimeout(timer); }, [query]);
  useEffect(() => { setOffset(0); }, [agenceId, debounced]);

  useEffect(() => {
    const current = ++requestId.current;
    setLoading(true); setError("");
    getJournal({ agence_id: agenceId ? Number(agenceId) : undefined, q: debounced || undefined, limit: PAGE_SIZE, offset })
      .then((data) => { if (current === requestId.current) setResult(data); })
      .catch((err: any) => { if (current === requestId.current) setError(err?.response?.data?.message || "Impossible de charger l'historique."); })
      .finally(() => { if (current === requestId.current) setLoading(false); });
  }, [agenceId, debounced, offset]);

  const th = "px-4 py-3 text-left font-mono text-sm font-bold text-primary uppercase";
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  return (
    <div>
      <p className="font-mono text-xs text-muted mb-4">Historique des changements de statut et de date de clôture : qui a modifié quoi, et quand. Les plus récents sont en premier.</p>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div>
          <label className="block font-mono text-xs text-muted mb-1">Service producteur</label>
          <select value={agenceId} onChange={(e) => setAgenceId(e.target.value)} className="ui-field">
            <option value="">Tous les services</option>
            {agences.map((agence) => <option key={agence.id} value={agence.id}>{agence.nom}</option>)}
          </select>
        </div>
        <div className="md:col-span-3">
          <label className="block font-mono text-xs text-muted mb-1">Recherche (dossier, boîte, utilisateur)</label>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ex. DOS-2015-001 ou agent@banque.ml" className="ui-field" />
        </div>
      </div>

      {error && <div className="mb-4 bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded font-mono text-sm">⚠ {error}</div>}
      {loading && !result.items.length ? <div className="py-12 text-center font-mono text-muted">Chargement…</div>
        : !result.items.length ? <div className="py-12 text-center font-mono text-muted">Aucun changement enregistré.</div>
        : <>
          <p className="font-mono text-xs text-muted mb-3">{result.total} changement{result.total > 1 ? "s" : ""}</p>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="bg-surface border-b border-border"><th className={th}>Date</th><th className={th}>Utilisateur</th><th className={th}>Origine</th><th className={th}>Service</th><th className={th}>Boîte</th><th className={th}>Dossier</th><th className={th}>Changement</th></tr></thead>
            <tbody>{result.items.map((entry) => (
              <tr key={entry.id} className="border-b border-border hover:bg-surface/50 align-top">
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{formatStamp(entry.created_at)}</td>
                <td className="px-4 py-3 text-xs">{entry.utilisateur || "—"}</td>
                <td className="px-4 py-3"><span className={`px-2 py-1 rounded text-xs font-mono ${entry.action === "import_fichier" ? "bg-accent/10 text-accent" : "bg-blue-50 text-blue-700"}`}>{entry.action === "import_fichier" ? "Import de fichier" : "Saisie manuelle"}</span></td>
                <td className="px-4 py-3">{entry.service_producteur ?? "—"}</td>
                <td className="px-4 py-3 font-mono text-xs">{entry.numero_boite}</td>
                <td className="px-4 py-3">{entry.reference_dossier ?? "—"}</td>
                <td className="px-4 py-3 text-xs">{changes(entry).map((part) => <p key={part}>{part}</p>)}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {result.total > PAGE_SIZE && (
            <div className="flex items-center justify-between gap-4 mt-4">
              <p className="font-mono text-xs text-muted">Page {page} / {pages}</p>
              <div className="flex gap-2">
                <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} className="ui-button ui-button-secondary ui-button-sm">← Précédent</button>
                <button type="button" disabled={offset + PAGE_SIZE >= result.total} onClick={() => setOffset(offset + PAGE_SIZE)} className="ui-button ui-button-secondary ui-button-sm">Suivant →</button>
              </div>
            </div>
          )}
        </>}
    </div>
  );
};

export default JournalDossiers;
