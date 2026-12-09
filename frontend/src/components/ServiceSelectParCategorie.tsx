import React from "react";
import { Agence, CATEGORIES_SERVICE, CategorieService } from "../services/agenceService";
import ServiceSelect from "./ServiceSelect";

interface Props {
  agences: Agence[];
  value: number | null;
  onChange: (id: number | null) => void;
  detail?: (agence: Agence) => string;
  /** Ajoute une entrée « Toutes… » en tête de chaque menu pour effacer le choix. */
  clearable?: boolean;
}

const TOUTES: Record<CategorieService, string> = {
  agence: "Toutes les agences",
  direction: "Toutes les directions",
  service: "Tous les services",
};

/**
 * Trois menus déroulants séparés (Agence, Direction, Service), chacun avec sa recherche.
 * Un seul choix à la fois : sélectionner dans un menu vide les deux autres.
 */
const ServiceSelectParCategorie: React.FC<Props> = ({ agences, value, onChange, detail, clearable }) => {
  const categorieDe = (a: Agence) => (a.categorie || "agence") as CategorieService;
  const choisie = agences.find((a) => a.id === value) || null;

  return (
    <div className="flex flex-wrap gap-4">
      {CATEGORIES_SERVICE.map(({ value: cat, label }) => {
        const liste = agences.filter((a) => categorieDe(a) === cat);
        const id = `select-${cat}`;
        return (
          <div key={cat} className="w-full sm:w-72">
            <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-primary">
              {label} <span className="font-normal text-muted">({liste.length})</span>
            </label>
            <ServiceSelect
              id={id}
              agences={liste}
              value={choisie && categorieDe(choisie) === cat ? choisie.id : null}
              onChange={(nouveau) => onChange(nouveau)}
              detail={detail}
              allLabel={clearable ? TOUTES[cat] : undefined}
              disabled={liste.length === 0}
              placeholder={liste.length === 0 ? "Aucun élément" : cat === "service" ? "Choisir un service" : `Choisir une ${label.toLowerCase()}`}
            />
          </div>
        );
      })}
    </div>
  );
};

export default ServiceSelectParCategorie;
