import React, { useCallback, useEffect, useRef, useState } from "react";
import { Agence, CATEGORIES_SERVICE, getAllAgences } from "../services/agenceService";
import BoiteDossiersPanel from "../components/BoiteDossiersPanel";
import ServiceSelect from "../components/ServiceSelect";
import { StoredLabel, listLabels } from "../services/labelService";
import ConservationImport from "../components/ConservationImport";
import ControleDossiers from "../components/ControleDossiers";
import JournalDossiers from "../components/JournalDossiers";
import { useAuth } from "../contexts/AuthContext";
import { TypeDocument, getTypesByAgence } from "../services/typeDocumentService";
import {
  ConservationPage, Dossier, DossierASortir, STATUTS_PRET, StatutPret,
  getDossiersASortir, searchDossiers, updateConservation,
} from "../services/dossierService";

const PAGE_SIZE = 50;
const EXPORT_PAGE_SIZE = 500;
type Tab = "recherche" | "a-sortir" | "import" | "controle" | "historique";

const formatDate = (value: string | null | undefined) =>
  value ? new Date(`${value}T00:00:00`).toLocaleDateString("fr-FR") : "—";
const statutLabel = (value: StatutPret | null) => STATUTS_PRET.find((item) => item.value === value)?.label ?? "Non renseigné";
const apiError = (err: any, fallback: string) => err?.response?.data?.message || fallback;
const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;

const StatutBadge: React.FC<{ value: StatutPret | null }> = ({ value }) => (
  <span className={`px-2 py-1 rounded text-xs font-mono ${value === "solde" ? "bg-green-100 text-green-700" : value === "en_cours" ? "bg-blue-50 text-blue-700" : "bg-surface text-muted"}`}>
    {statutLabel(value)}
  </span>
);

const Pager: React.FC<{ total: number; offset: number; onChange: (offset: number) => void }> = ({ total, offset, onChange }) => {
  if (total <= PAGE_SIZE) return null;
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pages = Math.ceil(total / PAGE_SIZE);
  return (
    <div className="flex items-center justify-between gap-4 mt-4">
      <p className="font-mono text-xs text-muted">Page {page} / {pages}</p>
      <div className="flex gap-2">
        <button type="button" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - PAGE_SIZE))} className="ui-button ui-button-secondary ui-button-sm">← Précédent</button>
        <button type="button" disabled={offset + PAGE_SIZE >= total} onClick={() => onChange(offset + PAGE_SIZE)} className="ui-button ui-button-secondary ui-button-sm">Suivant →</button>
      </div>
    </div>
  );
};

// Fiche d'un dossier : tout son contenu + saisie du statut / de la date de clôture.
const DossierModal: React.FC<{ dossier: Dossier; onClose: () => void; onSaved: (dossier: Dossier) => void }> = ({ dossier, onClose, onSaved }) => {
  const [statut, setStatut] = useState<string>(dossier.statut_pret ?? "");
  const [cloture, setCloture] = useState(dossier.date_cloture ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const saved = await updateConservation(dossier.id, { statut_pret: (statut || null) as StatutPret | null, date_cloture: cloture || null });
      onSaved({ ...dossier, statut_pret: saved.statut_pret, date_cloture: saved.date_cloture });
    } catch (err: any) { setError(apiError(err, "Impossible d'enregistrer.")); }
    finally { setSaving(false); }
  };

  const fields = Object.entries(dossier.data).filter(([key]) => !key.startsWith("_"));
  return (
    <div className="ui-modal-overlay" onClick={onClose}>
      <form onSubmit={submit} onClick={(event) => event.stopPropagation()} className="ui-modal-panel max-w-2xl space-y-4">
        <div className="ui-modal-header">
          <h2 className="ui-modal-title">Dossier {dossier.reference_dossier ?? `n° ${dossier.position}`} — boîte {dossier.numero_boite}</h2>
          <button type="button" onClick={onClose} className="ui-icon-button text-xl" aria-label="Fermer">✕</button>
        </div>
        <div className="max-h-64 overflow-y-auto border border-border rounded">
          <table className="w-full text-sm"><tbody>
            {fields.map(([key, value]) => (
              <tr key={key} className="border-b border-border last:border-0">
                <th className="px-3 py-2 text-left font-mono text-xs text-muted align-top w-2/5">{key}</th>
                <td className="px-3 py-2 break-words">{String(value ?? "") || "—"}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-primary mb-1.5">Statut du prêt</label>
            <select value={statut} onChange={(e) => setStatut(e.target.value)} className="ui-field">
              <option value="">Non renseigné</option>
              {STATUTS_PRET.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-primary mb-1.5">Date de clôture du crédit</label>
            <input type="date" value={cloture} onChange={(e) => setCloture(e.target.value)} className="ui-field" />
          </div>
        </div>
        <p className="font-mono text-xs text-muted">Renseigner une date de clôture marque le prêt comme soldé s'il n'a pas de statut. La durée de conservation court à partir de cette date.</p>
        {error && <p className="text-red-600 text-xs font-mono">⚠ {error}</p>}
        <button disabled={saving} className="ui-button ui-button-primary ui-button-block ui-button-lg">{saving ? "Enregistrement…" : "Enregistrer"}</button>
      </form>
    </div>
  );
};

const DossiersPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [tab, setTab] = useState<Tab>("recherche");
  const [agences, setAgences] = useState<Agence[]>([]);
  const [types, setTypes] = useState<TypeDocument[]>([]);
  const [categorie, setCategorie] = useState("");
  const [vue, setVue] = useState<"dossiers" | "boites">("dossiers");
  const [boites, setBoites] = useState<StoredLabel[]>([]);
  const [boiteOuverte, setBoiteOuverte] = useState<string | null>(null);
  const [boitesVisibles, setBoitesVisibles] = useState(100);
  const [agenceId, setAgenceId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<{ total: number; items: Dossier[] }>({ total: 0, items: [] });
  const [selected, setSelected] = useState<Dossier | null>(null);

  const [annee, setAnnee] = useState(new Date().getFullYear());
  const [sortir, setSortir] = useState<ConservationPage | null>(null);
  const [sortirOffset, setSortirOffset] = useState(0);

  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    getAllAgences(true).then((response) => setAgences(response.data)).catch((err) => setError(apiError(err, "Impossible de charger les services producteurs.")));
  }, []);

  // Vue « par boîte » : les boîtes du service choisi (et du type choisi).
  useEffect(() => {
    setBoiteOuverte(null); setBoitesVisibles(100);
    if (vue !== "boites" || !agenceId) { setBoites([]); return; }
    let annule = false;
    listLabels(Number(agenceId)).then((labels) => { if (!annule) setBoites(labels); }).catch(() => { if (!annule) setBoites([]); });
    return () => { annule = true; };
  }, [vue, agenceId]);

  useEffect(() => {
    setTypeId(""); setTypes([]);
    if (!agenceId) return;
    getTypesByAgence(Number(agenceId)).then((response) => setTypes(response.data)).catch(() => setTypes([]));
  }, [agenceId]);

  useEffect(() => { const timer = setTimeout(() => setDebounced(query.trim()), 350); return () => clearTimeout(timer); }, [query]);
  useEffect(() => { setOffset(0); }, [agenceId, typeId, debounced]);
  useEffect(() => { setSortirOffset(0); }, [agenceId, typeId, annee]);

  const load = useCallback(async () => {
    const current = ++requestId.current;
    setError("");
    if (tab === "import" || tab === "controle" || tab === "historique") return;
    try {
      if (tab === "recherche") {
        if (!agenceId) { setResult({ total: 0, items: [] }); return; }
        setLoading(true);
        const data = await searchDossiers({ agence_id: Number(agenceId), type_document_id: typeId ? Number(typeId) : undefined, q: debounced || undefined, limit: PAGE_SIZE, offset });
        if (current === requestId.current) setResult(data);
      } else {
        setLoading(true);
        const data = await getDossiersASortir({ annee, agence_id: agenceId ? Number(agenceId) : undefined, type_document_id: typeId ? Number(typeId) : undefined, limit: PAGE_SIZE, offset: sortirOffset });
        if (current === requestId.current) setSortir(data);
      }
    } catch (err: any) {
      if (current === requestId.current) setError(apiError(err, "Impossible de charger les dossiers."));
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [tab, agenceId, typeId, debounced, offset, annee, sortirOffset]);
  useEffect(() => { load(); }, [load]);

  const exportCsv = async () => {
    setExporting(true); setError(""); setMessage("");
    try {
      const rows: DossierASortir[] = [];
      let total = 0, skip = 0, duree = 20;
      do {
        const page = await getDossiersASortir({ annee, agence_id: agenceId ? Number(agenceId) : undefined, type_document_id: typeId ? Number(typeId) : undefined, limit: EXPORT_PAGE_SIZE, offset: skip });
        rows.push(...page.items); total = page.total; duree = page.duree_conservation; skip += EXPORT_PAGE_SIZE;
        if (!page.items.length) break;
      } while (rows.length < total);
      const header = ["Service producteur", "Type de document", "Boîte", "Dossier", "Client", "Date de clôture", "Échéance", "En retard"];
      const lines = rows.map((row) => [row.service_producteur, row.type_document, row.numero_boite, row.reference_dossier, row.client, formatDate(row.date_cloture), formatDate(row.date_echeance), row.en_retard ? "Oui" : "Non"].map(csvCell).join(";"));
      const blob = new Blob(["\uFEFF" + [header.map(csvCell).join(";"), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob); link.download = `dossiers-a-sortir-${annee}.csv`; link.click();
      URL.revokeObjectURL(link.href);
      setMessage(`✅ ${rows.length} dossier${rows.length > 1 ? "s" : ""} exporté${rows.length > 1 ? "s" : ""} (conservation : ${duree} ans après la clôture).`);
    } catch (err: any) { setError(apiError(err, "Export impossible.")); }
    finally { setExporting(false); }
  };

  const onSaved = (dossier: Dossier) => {
    setResult((current) => ({ ...current, items: current.items.map((item) => (item.id === dossier.id ? { ...item, statut_pret: dossier.statut_pret, date_cloture: dossier.date_cloture } : item)) }));
    setSelected(null); setMessage("✅ Dossier mis à jour.");
  };

  const years = Array.from({ length: 12 }, (_, index) => new Date().getFullYear() - 2 + index);
  const th = "px-4 py-3 text-left text-sm font-semibold text-primary";

  return (
    <div className="w-full">
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight text-primary">Dossiers</h1>
        <p className="text-base text-muted mt-1">Retrouvez un dossier de crédit sans recharger de fichier et suivez les dossiers à sortir selon la durée de conservation.</p>
      </div>

      <div className="ui-card ui-card-raised p-6">
        <div className="flex gap-2 mb-6" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "recherche"} onClick={() => setTab("recherche")} className={`ui-button ui-button-sm ${tab === "recherche" ? "ui-button-primary" : "ui-button-secondary"}`}>Recherche</button>
          <button type="button" role="tab" aria-selected={tab === "a-sortir"} onClick={() => setTab("a-sortir")} className={`ui-button ui-button-sm ${tab === "a-sortir" ? "ui-button-primary" : "ui-button-secondary"}`}>À sortir (conservation)</button>
          {isAdmin && <button type="button" role="tab" aria-selected={tab === "import"} onClick={() => setTab("import")} className={`ui-button ui-button-sm ${tab === "import" ? "ui-button-primary" : "ui-button-secondary"}`}>Importer des clôtures</button>}
          <button type="button" role="tab" aria-selected={tab === "controle"} onClick={() => setTab("controle")} className={`ui-button ui-button-sm ${tab === "controle" ? "ui-button-primary" : "ui-button-secondary"}`}>Contrôle</button>
          <button type="button" role="tab" aria-selected={tab === "historique"} onClick={() => setTab("historique")} className={`ui-button ui-button-sm ${tab === "historique" ? "ui-button-primary" : "ui-button-secondary"}`}>Historique</button>
        </div>

        {tab === "import" && isAdmin ? <ConservationImport agences={agences} /> : tab === "controle" ? <ControleDossiers agences={agences} /> : tab === "historique" ? <JournalDossiers agences={agences} /> : <>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-6">
          <div>
            <label className="block text-sm font-medium text-primary mb-1.5">Catégorie</label>
            <select value={categorie} onChange={(e) => { setCategorie(e.target.value); setAgenceId(""); }} className="ui-field">
              <option value="">{tab === "a-sortir" ? "Toutes les catégories" : "Choisir…"}</option>
              {CATEGORIES_SERVICE.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-primary mb-1.5">Service producteur{tab === "a-sortir" ? " (optionnel)" : ""}</label>
            <ServiceSelect
              agences={agences.filter((a) => !categorie || (a.categorie || "agence") === categorie)}
              value={agenceId ? Number(agenceId) : null}
              onChange={(id) => setAgenceId(id ? String(id) : "")}
              disabled={tab === "recherche" && !categorie}
              allLabel={tab === "a-sortir" ? "Tous les services" : undefined}
              placeholder="Choisir…"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-primary mb-1.5">Type de document</label>
            <select value={typeId} onChange={(e) => setTypeId(e.target.value)} disabled={!agenceId} className="ui-field">
              <option value="">Tous les types</option>
              {types.map((type) => <option key={type.id} value={type.id}>{type.nom}</option>)}
            </select>
          </div>
          {tab === "recherche" ? (
            <div>
              <label className="block text-sm font-medium text-primary mb-1.5">Recherche (dossier, client, boîte…)</label>
              <input value={query} onChange={(e) => setQuery(e.target.value)} disabled={!agenceId} placeholder="Ex. DOS-2015-001, nom du client, n° de boîte" className="ui-field" />
            </div>
          ) : (
            <>
              <div>
                <label className="block text-sm font-medium text-primary mb-1.5">À sortir au plus tard en</label>
                <select value={annee} onChange={(e) => setAnnee(Number(e.target.value))} className="ui-field">
                  {years.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </div>
              <div className="flex items-end">
                <button type="button" onClick={exportCsv} disabled={exporting || !sortir?.total} className="ui-button ui-button-secondary ui-button-sm w-full">{exporting ? "Export…" : "⬇ Exporter en CSV"}</button>
              </div>
            </>
          )}
        </div>

        {error && <div className="mb-4 bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded font-mono text-sm">⚠ {error}</div>}
        {message && <div className="mb-4 bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded font-mono text-sm">{message}</div>}

        {tab === "recherche" ? (
          !agenceId ? <div className="py-12 text-center font-mono text-muted">Choisissez une catégorie puis un service producteur pour afficher ses dossiers.</div>
          : <>
          <div className="flex gap-2 mb-4">
            <button type="button" onClick={() => setVue("dossiers")} className={`ui-button ui-button-sm ${vue === "dossiers" ? "ui-button-primary" : "ui-button-secondary"}`}>Voir les dossiers</button>
            <button type="button" onClick={() => setVue("boites")} className={`ui-button ui-button-sm ${vue === "boites" ? "ui-button-primary" : "ui-button-secondary"}`}>Voir les boîtes</button>
          </div>
          {vue === "boites" ? (() => {
            const filtrees = boites
              .filter((b) => !typeId || String(b.type_document_id) === typeId)
              .filter((b) => !debounced || String(b.numero_boite).toLowerCase().includes(debounced.toLowerCase()))
              .sort((a, b) => String(a.numero_boite).localeCompare(String(b.numero_boite), "fr", { numeric: true }));
            return !filtrees.length ? <div className="py-12 text-center font-mono text-muted">Aucune boîte trouvée.</div> : (
              <div className="space-y-3">
                <p className="font-mono text-sm text-muted">{filtrees.length} boîte{filtrees.length > 1 ? "s" : ""}</p>
                {filtrees.slice(0, boitesVisibles).map((b) => {
                  const cle = `${b.type_document_id}-${b.numero_boite}`;
                  const ouverte = boiteOuverte === cle;
                  return (
                    <div key={cle} className="border border-border rounded bg-white">
                      <div className="flex items-center justify-between px-4 py-3">
                        <span className="font-mono font-bold text-primary">📦 {b.numero_boite}<span className="ml-3 text-muted font-normal">{b.rows?.length ?? 0} dossier{(b.rows?.length ?? 0) > 1 ? "s" : ""}</span></span>
                        <button type="button" onClick={() => setBoiteOuverte(ouverte ? null : cle)} className="ui-button ui-button-sm ui-button-secondary">{ouverte ? "Fermer la boîte" : "📂 Ouvrir la boîte"}</button>
                      </div>
                      {ouverte && <BoiteDossiersPanel agenceId={Number(agenceId)} typeId={b.type_document_id} numeroBoite={String(b.numero_boite)} />}
                    </div>
                  );
                })}
                {filtrees.length > boitesVisibles && <button type="button" onClick={() => setBoitesVisibles(boitesVisibles + 100)} className="ui-button ui-button-secondary ui-button-sm">Afficher 100 boîtes de plus</button>}
              </div>
            );
          })()
          : loading && !result.items.length ? <div className="py-12 text-center font-mono text-muted">Chargement…</div>
          : !result.items.length ? <div className="py-12 text-center font-mono text-muted">Aucun dossier trouvé.</div>
          : <>
            <p className="font-mono text-xs text-muted mb-3">{result.total} dossier{result.total > 1 ? "s" : ""}</p>
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="bg-surface border-b border-border"><th className={th}>Boîte</th><th className={th}>Dossier</th><th className={th}>Client</th><th className={th}>Actions</th></tr></thead>
              <tbody>{result.items.map((dossier) => (
                <tr key={dossier.id} className="border-b border-border hover:bg-surface/50">
                  <td className="px-4 py-3 font-mono text-xs">{dossier.numero_boite}</td>
                  <td className="px-4 py-3">{dossier.reference_dossier ?? <span className="text-muted">—</span>}</td>
                  <td className="px-4 py-3">{dossier.client ?? <span className="text-muted">—</span>}</td>
                  <td className="px-4 py-3"><button type="button" onClick={() => setSelected(dossier)} className="text-blue-600 text-xs font-mono hover:underline">Voir / modifier</button></td>
                </tr>
              ))}</tbody>
            </table></div>
            <Pager total={result.total} offset={offset} onChange={setOffset} />
          </>}</>
        ) : (
          loading && !sortir ? <div className="py-12 text-center font-mono text-muted">Chargement…</div>
          : !sortir?.total ? <div className="py-12 text-center font-mono text-muted">Aucun dossier à sortir pour {annee}.</div>
          : <>
            <p className="font-mono text-xs text-muted mb-3">{sortir.total} dossier{sortir.total > 1 ? "s" : ""} à sortir au plus tard en {sortir.annee} — conservation de {sortir.duree_conservation} ans après la clôture du crédit.</p>
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="bg-surface border-b border-border"><th className={th}>Service producteur</th><th className={th}>Type</th><th className={th}>Boîte</th><th className={th}>Dossier</th><th className={th}>Client</th><th className={th}>Clôture</th><th className={th}>Échéance</th></tr></thead>
              <tbody>{sortir.items.map((item) => (
                <tr key={item.id} className="border-b border-border hover:bg-surface/50">
                  <td className="px-4 py-3">{item.service_producteur}</td>
                  <td className="px-4 py-3">{item.type_document}</td>
                  <td className="px-4 py-3 font-mono text-xs">{item.numero_boite}</td>
                  <td className="px-4 py-3">{item.reference_dossier ?? <span className="text-muted">—</span>}</td>
                  <td className="px-4 py-3">{item.client ?? <span className="text-muted">—</span>}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted">{formatDate(item.date_cloture)}</td>
                  <td className="px-4 py-3"><span className="font-mono text-xs">{formatDate(item.date_echeance)}</span>{item.en_retard && <span className="ml-2 px-2 py-1 rounded text-xs font-mono bg-red-100 text-red-700">En retard</span>}</td>
                </tr>
              ))}</tbody>
            </table></div>
            <Pager total={sortir.total} offset={sortirOffset} onChange={setSortirOffset} />
          </>
        )}
        </>}
      </div>

      {selected && <DossierModal dossier={selected} onClose={() => setSelected(null)} onSaved={onSaved} />}
    </div>
  );
};

export default DossiersPage;
