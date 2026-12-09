import React from "react";
import { useSearchParams } from "react-router-dom";
import RecherchePage from "./RecherchePage";
import AgencePage from "./AgencePage";

const ONGLETS = [
  { value: "recherche", label: "Rechercher" },
  { value: "parcourir", label: "Parcourir par service" },
] as const;

/** Onglet « Recherche » : recherche d'archives, et parcours des boîtes par service producteur. */
const RechercheHub: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const actif = params.get("vue") === "parcourir" ? "parcourir" : "recherche";

  return (
    <div className="w-full">
      <div role="tablist" aria-label="Mode de recherche" className="mb-6 inline-flex rounded-lg border border-border bg-white p-1">
        {ONGLETS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={actif === o.value}
            onClick={() => setParams(o.value === "recherche" ? {} : { vue: o.value })}
            className={`rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              actif === o.value ? "bg-primary text-white" : "text-muted hover:text-primary"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {actif === "recherche" ? <RecherchePage /> : <AgencePage vue="parcourir" />}
    </div>
  );
};

export default RechercheHub;
