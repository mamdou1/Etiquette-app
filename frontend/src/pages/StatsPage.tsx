import React, { useEffect, useMemo, useState } from "react";
import { getStats, LigneStat } from "../services/statsService";
import { Agence } from "../services/agenceService";
import ServiceSelectParCategorie from "../components/ServiceSelectParCategorie";

type Vue = "detail" | "type" | "annee" | "service";

const VUES: { value: Vue; label: string }[] = [
  { value: "detail", label: "Détail" },
  { value: "type", label: "Par type de document" },
  { value: "annee", label: "Par année" },
  { value: "service", label: "Par service" },
];

const fmt = (n: number) => n.toLocaleString("fr-FR");
const anneeLabel = (a: string) => a || "Sans année";

// Regroupe les lignes selon les colonnes demandées et additionne boîtes et dossiers.
function regrouper(lignes: LigneStat[], cle: (l: LigneStat) => string[]) {
  const map = new Map<string, { cols: string[]; boites: number; dossiers: number }>();
  lignes.forEach((l) => {
    const cols = cle(l);
    const k = cols.join("\u0000");
    const cur = map.get(k) || { cols, boites: 0, dossiers: 0 };
    cur.boites += l.boites;
    cur.dossiers += l.dossiers;
    map.set(k, cur);
  });
  return Array.from(map.values());
}

const StatsPage: React.FC = () => {
  const [lignes, setLignes] = useState<LigneStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [serviceId, setServiceId] = useState<number | null>(null);
  const [type, setType] = useState("");
  const [annee, setAnnee] = useState("");
  const [vue, setVue] = useState<Vue>("detail");

  useEffect(() => {
    getStats()
      .then(setLignes)
      .catch(() => setError("Impossible de charger les statistiques."))
      .finally(() => setLoading(false));
  }, []);

  // Liste des services présents dans les données, au format attendu par le menu déroulant.
  const services = useMemo(() => {
    const map = new Map<number, Agence>();
    lignes.forEach((l) => {
      if (!map.has(l.agence_id)) map.set(l.agence_id, { id: l.agence_id, nom: l.agence, categorie: l.categorie, active: true } as unknown as Agence);
    });
    return Array.from(map.values());
  }, [lignes]);
  const types = useMemo(
    () => Array.from(new Set(lignes.filter((l) => serviceId === null || l.agence_id === serviceId).map((l) => l.type_document))).sort((a, b) => a.localeCompare(b, "fr")),
    [lignes, serviceId]
  );
  const annees = useMemo(
    () => Array.from(new Set(lignes.filter((l) => (serviceId === null || l.agence_id === serviceId) && (!type || l.type_document === type)).map((l) => l.annee))).sort(),
    [lignes, serviceId, type]
  );

  const filtrees = useMemo(
    () => lignes.filter((l) => (serviceId === null || l.agence_id === serviceId) && (!type || l.type_document === type) && (!annee || l.annee === annee)),
    [lignes, serviceId, type, annee]
  );

  const { colonnes, rows } = useMemo(() => {
    const tri = (a: string[], b: string[]) => a.join(" ").localeCompare(b.join(" "), "fr", { numeric: true });
    let colonnes: string[];
    let rows: { cols: string[]; boites: number; dossiers: number }[];
    if (vue === "type") {
      colonnes = ["Type de document"];
      rows = regrouper(filtrees, (l) => [l.type_document]);
    } else if (vue === "annee") {
      colonnes = ["Année"];
      rows = regrouper(filtrees, (l) => [anneeLabel(l.annee)]);
    } else if (vue === "service") {
      colonnes = ["Service producteur"];
      rows = regrouper(filtrees, (l) => [l.agence]);
    } else {
      colonnes = ["Service producteur", "Type de document", "Année"];
      rows = regrouper(filtrees, (l) => [l.agence, l.type_document, anneeLabel(l.annee)]);
    }
    rows.sort((a, b) => tri(a.cols, b.cols));
    return { colonnes, rows };
  }, [filtrees, vue]);

  const totalBoites = filtrees.reduce((s, l) => s + l.boites, 0);
  const totalDossiers = filtrees.reduce((s, l) => s + l.dossiers, 0);
  const nbAnnees = new Set(filtrees.map((l) => l.annee)).size;

  const exporterCsv = () => {
    const echap = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const entete = [...colonnes, "Boîtes", "Dossiers"];
    const corps = rows.map((r) => [...r.cols, r.boites, r.dossiers]);
    const total = [...colonnes.map((_, i) => (i === 0 ? "Total" : "")), totalBoites, totalDossiers];
    // Séparateur « ; » et BOM : s'ouvre correctement dans Excel en français.
    const csv = "\uFEFF" + [entete, ...corps, total].map((l) => l.map(echap).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `statistiques-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const labelCls = "block text-sm font-medium text-primary mb-1.5";
  const th = "px-4 py-3 text-left text-sm font-semibold text-primary";
  const thNum = "px-4 py-3 text-right text-sm font-semibold text-primary";

  return (
    <div className="w-full">
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight text-primary">Statistiques</h1>
        <p className="text-base text-muted mt-1">
          Nombre de boîtes et de dossiers par service producteur, type de document et année.
        </p>
      </div>

      <div className="ui-card p-5 mb-6">
        <p className="mb-2 text-sm font-medium text-primary">Service producteur</p>
        <div className="mb-5">
          <ServiceSelectParCategorie
            agences={services}
            value={serviceId}
            onChange={(id) => { setServiceId(id); setType(""); setAnnee(""); }}
            clearable
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="stat-type" className={labelCls}>Type de document</label>
            <select id="stat-type" className="ui-field" value={type} onChange={(e) => { setType(e.target.value); setAnnee(""); }}>
              <option value="">Tous les types</option>
              {types.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="stat-annee" className={labelCls}>Année</label>
            <select id="stat-annee" className="ui-field" value={annee} onChange={(e) => setAnnee(e.target.value)}>
              <option value="">Toutes les années</option>
              {annees.map((a) => <option key={a || "none"} value={a}>{anneeLabel(a)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="stat-vue" className={labelCls}>Afficher</label>
            <select id="stat-vue" className="ui-field" value={vue} onChange={(e) => setVue(e.target.value as Vue)}>
              {VUES.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </div>
        </div>
      </div>

      {error && <p role="alert" className="mb-6 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {loading ? (
        <div className="py-12 text-center text-muted">Chargement…</div>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            {[
              ["Boîtes", fmt(totalBoites)],
              ["Dossiers", fmt(totalDossiers)],
              ["Années couvertes", fmt(nbAnnees)],
            ].map(([titre, valeur]) => (
              <div key={titre} className="ui-card p-5">
                <p className="text-sm text-muted">{titre}</p>
                <p className="mt-1 text-3xl font-bold tracking-tight text-primary tabular-nums">{valeur}</p>
              </div>
            ))}
          </div>

          <div className="ui-card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
              <h2 className="text-lg font-bold text-primary">Résultats</h2>
              <button type="button" onClick={exporterCsv} disabled={rows.length === 0} className="ui-button ui-button-secondary ui-button-sm">
                Exporter en CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-base">
                <thead>
                  <tr className="bg-surface border-b border-border">
                    {colonnes.map((c) => <th key={c} className={th}>{c}</th>)}
                    <th className={thNum}>Boîtes</th>
                    <th className={thNum}>Dossiers</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr><td colSpan={colonnes.length + 2} className="px-4 py-10 text-center text-muted">Aucune donnée pour cette sélection.</td></tr>
                  )}
                  {rows.map((r) => (
                    <tr key={r.cols.join("|")} className="border-b border-border hover:bg-surface/50">
                      {r.cols.map((c, i) => <td key={i} className="px-4 py-3">{c}</td>)}
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{fmt(r.boites)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{fmt(r.dossiers)}</td>
                    </tr>
                  ))}
                </tbody>
                {rows.length > 0 && (
                  <tfoot>
                    <tr className="bg-surface font-bold text-primary">
                      <td className="px-4 py-3" colSpan={colonnes.length}>Total</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{fmt(totalBoites)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{fmt(totalDossiers)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default StatsPage;
