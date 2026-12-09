import React, { useEffect, useMemo, useRef, useState } from "react";
import { Agence, CATEGORIES_SERVICE, CategorieService } from "../services/agenceService";

interface Props {
  agences: Agence[];
  value: number | null;
  onChange: (id: number | null) => void;
  /** Texte secondaire affiché à droite de chaque service (ex. nombre de types). */
  detail?: (agence: Agence) => string;
  placeholder?: string;
  /** Si fourni, ajoute en tête de liste une entrée qui efface le choix (ex. « Tous les services »). */
  allLabel?: string;
  disabled?: boolean;
  id?: string;
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Menu déroulant avec recherche, les services producteurs étant regroupés
 * par catégorie (agences, directions, services). Reste lisible avec des centaines d'entrées.
 */
const ServiceSelect: React.FC<Props> = ({ agences, value, onChange, detail, placeholder = "Choisir un service producteur", allLabel, disabled, id }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    searchRef.current?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const groupes = useMemo(() => {
    const q = norm(query.trim());
    return CATEGORIES_SERVICE.map(({ value: cat, label }) => ({
      cat,
      titre: `${label}s`,
      items: agences
        .filter((a) => ((a.categorie || "agence") as CategorieService) === cat && (!q || norm(a.nom).includes(q)))
        .sort((a, b) => a.nom.localeCompare(b.nom, "fr")),
    })).filter((g) => g.items.length > 0);
  }, [agences, query]);

  const selection = agences.find((a) => a.id === value) || null;
  const choisir = (a: Agence) => { onChange(a.id); setOpen(false); setQuery(""); };

  return (
    <div ref={rootRef} className="relative w-full" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="ui-field flex items-center justify-between gap-3 text-left"
      >
        <span className={selection || allLabel ? "text-primary" : "text-muted"}>{selection ? selection.nom : allLabel || placeholder}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[18rem] overflow-hidden rounded-lg border border-border bg-white shadow-xl">
          <div className="border-b border-border p-2">
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un service…"
              aria-label="Rechercher un service producteur"
              className="ui-field !min-h-10"
            />
          </div>
          <ul role="listbox" className="max-h-80 overflow-y-auto py-1">
            {allLabel && !query && (
              <li role="option" aria-selected={value === null}>
                <button type="button" onClick={() => { onChange(null); setOpen(false); }} className="flex w-full px-4 py-2 text-left text-base text-primary hover:bg-surface">{allLabel}</button>
              </li>
            )}
            {groupes.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">Aucun résultat.</li>}
            {groupes.map((g) => (
              <li key={g.cat} role="group" aria-label={g.titre}>
                {groupes.length > 1 && <p className="sticky top-0 bg-surface px-4 py-1.5 text-xs font-semibold text-muted">{g.titre} ({g.items.length})</p>}
                <ul>
                  {g.items.map((a) => (
                    <li key={a.id} role="option" aria-selected={a.id === value}>
                      <button
                        type="button"
                        onClick={() => choisir(a)}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-base transition-colors hover:bg-surface ${a.id === value ? "bg-surface font-semibold text-primary" : "text-primary"}`}
                      >
                        <span>{a.nom}</span>
                        {detail && <span className="shrink-0 text-sm text-muted">{detail(a)}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default ServiceSelect;
