import React, { useRef, useState } from "react";
import { logFrontendPerf } from "../utils/performance";

interface Props {
  onFile: (file: File) => void;
  loading: boolean;
}

const FileUpload: React.FC<Props> = ({ onFile, loading }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  const handle = (file: File | undefined) => {
    if (!file) return;
    if (!file.name.match(/\.(xlsx|xls)$/i)) {
      alert("Veuillez sélectionner un fichier .xlsx ou .xls");
      return;
    }
    logFrontendPerf("file-selected", 0, { fileBytes: file.size });
    onFile(file);
  };

  return (
    <div
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files[0]); }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } }}
      className={`border-2 border-dashed rounded-lg cursor-pointer text-center py-10 px-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40
        ${drag ? "border-accent bg-accent-soft" : "border-border-strong bg-surface hover:border-accent hover:bg-accent-soft"}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) => handle(e.target.files?.[0])}
      />
      {loading ? (
        <p className="text-sm text-muted font-mono animate-pulse">Envoi et traitement en cours…</p>
      ) : (
        <>
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-accent shadow-sm ring-1 ring-border">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M5 20h14" />
            </svg>
          </span>
          <p className="font-medium text-primary">Déposez un fichier Excel ici</p>
          <p className="mt-1 text-sm text-muted">ou cliquez pour le choisir (.xlsx, .xls)</p>
        </>
      )}
    </div>
  );
};

export default FileUpload;
