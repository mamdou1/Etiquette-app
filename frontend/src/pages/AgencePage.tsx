import BoxRangeGenerator from '../components/BoxRangeGenerator';
import { listLabels, labelToRecord, StoredLabel } from '../services/labelService';
import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import AgenceManager from '../components/AgenceManager';
import HierarchyTree from '../components/HierarchyTree';
import ServiceSelectParCategorie from '../components/ServiceSelectParCategorie';
import PrintModal from '../components/PrintModal';
import AddBoiteModal from '../components/AddBoiteModal';
import { estArchiveHistorique } from '../services/typeDocumentService';
import { Agence, getAllAgences, getAgenceHierarchy, getBoitesByAgence, HierarchyData } from '../services/agenceService';
import { getMetaFieldsByType, MetaField } from '../services/metaFieldService';
import { useSettings } from '../contexts/SettingsContext';
import { createPerfId, logFrontendPerf, perfNow, printWithPerformance } from '../utils/performance';

const Toast: React.FC<{ message: string; type?: 'success' | 'error' }> = ({ message, type = 'success' }) => {
  if (!message) return null;
  const colors = {
    success: 'bg-green-50 border-green-200 text-green-700',
    error: 'bg-red-50 border-red-200 text-red-600',
  };
  return (
    <div className={`fixed top-4 right-4 p-4 rounded-lg border shadow-lg z-50 max-w-md ${colors[type]}`}>
      {type === 'success' ? '✅' : '❌'} {message}
    </div>
  );
};

interface AgencePageProps {
  /** « gestion » : liste des services producteurs ; « parcourir » : boîtes et impression par service. */
  vue?: 'gestion' | 'parcourir';
}

const AgencePage: React.FC<AgencePageProps> = ({ vue = 'gestion' }) => {
  const { setVisibleFields, visibleFields, setFilters } = useSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  const demandeImpression = useRef(false);

  const [agences, setAgences] = useState<Agence[]>([]);
  const [selectedAgenceId, setSelectedAgenceId] = useState<number | null>(null);
  const [hierarchy, setHierarchy] = useState<HierarchyData | null>(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const [expandedTypeId, setExpandedTypeId] = useState<number | null>(null);
  const [expandedAnnee, setExpandedAnnee] = useState<string | null>(null);
  const [typePages, setTypePages] = useState<Record<number, number>>({});
  const [anneePages, setAnneePages] = useState<Record<string, number>>({});
  const itemsPerPage = 5;

  const [printModal, setPrintModal] = useState<{
    isOpen: boolean;
    boxes: Array<{ boxNumber: string; records: any[]; year?: string }>;
    title: string;
    level: 'agence' | 'type' | 'annee' | 'boite';
    visibleFields: string[];
    fields: string[];
    metaFields: Array<{ id: number; name: string; label: string; field_type: string }>;
  }>({
    isOpen: false,
    boxes: [],
    title: '',
    level: 'agence',
    visibleFields: [],
    fields: [],
    metaFields: [],
  });

  const [addModal, setAddModal] = useState<{
    isOpen: boolean;
    typeId: number | null;
    typeNom: string;
  }>({
    isOpen: false,
    typeId: null,
    typeNom: '',
  });

  const [metaFields, setMetaFields] = useState<MetaField[]>([]);
  const [loadingMetaFields, setLoadingMetaFields] = useState(false);
  const [currentTypeId, setCurrentTypeId] = useState<number | null>(null);
  const [selectedPrintYears, setSelectedPrintYears] = useState<string[]>([]);

  const loadAgences = async () => {
    try {
      const response = await getAllAgences();
      setAgences(response.data);
    } catch (error) {
      setToast({ message: 'Impossible de charger les agences', type: 'error' });
    }
  };

  const loadHierarchy = async (agenceId: number) => {
    setLoading(true);
    try {
      const response = await getAgenceHierarchy(agenceId);
      if (response.success) {
        setHierarchy({ ...response.data, types: (response.data.types || []).filter((t: { nom: string }) => !estArchiveHistorique(t.nom)) });
        
        // ✅ Récupérer les MetaFields du premier type
        if (response.data.types && response.data.types.length > 0) {
          const firstTypeId = response.data.types[0].id;
          setCurrentTypeId(firstTypeId);
          try {
            const metaFieldsResponse = await getMetaFieldsByType(firstTypeId);
            if (metaFieldsResponse.success) {
              setMetaFields(metaFieldsResponse.data);
              // ✅ Utiliser les noms des metaFields comme champs visibles
              const metaFieldNames = metaFieldsResponse.data.map((mf: { name: string }) => mf.name);
              setVisibleFields(metaFieldNames);
            }
          } catch (err) {
            console.warn('Erreur chargement MetaFields:', err);
          }
        }
      }
    } catch (error) {
      setToast({ message: 'Impossible de charger la hiérarchie', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const loadMetaFields = async (typeId: number) => {
    setLoadingMetaFields(true);
    try {
      const response = await getMetaFieldsByType(typeId);
      setMetaFields(response.data || []);
    } catch (error) {
      setToast({ message: 'Impossible de charger les champs', type: 'error' });
    } finally {
      setLoadingMetaFields(false);
    }
  };

  useEffect(() => {
    loadAgences();
  }, []);

  useEffect(() => {
    if (selectedAgenceId) {
      loadHierarchy(selectedAgenceId);
    }
  }, [selectedAgenceId]);

  const getTypePage = (typeId: number) => typePages[typeId] || 1;
  const getAnneePage = (key: string) => anneePages[key] || 1;

  const setTypePage = (typeId: number, page: number) => {
    setTypePages(prev => ({ ...prev, [typeId]: page }));
  };

  const setAnneePage = (key: string, page: number) => {
    setAnneePages(prev => ({ ...prev, [key]: page }));
  };

  const getPaginatedBoites = (boites: any[], page: number) => {
    const start = (page - 1) * itemsPerPage;
    return boites.slice(start, start + itemsPerPage);
  };

  const handlePrintBoxes = async (boxes: Array<{ boxNumber: string; records: any[]; year?: string }>, title: string, level: 'agence' | 'type' | 'annee' | 'boite') => {
    if (!selectedAgenceId) return;

    const perfId = createPerfId();
    const preparationStartedAt = perfNow();
    const selectedBoxCount = boxes.length;
    try {
      // La hiérarchie ne sert qu'à naviguer. Pour l'impression, relire les
      // colonnes Excel réellement enregistrées dans meta_field_values.
      const response = await getBoitesByAgence(selectedAgenceId);
      const labels = await listLabels(selectedAgenceId);
      const selectedKeys = new Set(boxes.flatMap(box => box.records.map(record => `${record.__typeId || record.type_document}|${box.boxNumber}|${box.year || 'Sans année'}`)));
      const recordsByBox = new Map<string, any>();

      (response.data || []).forEach((row: any) => {
        const key = `${row.type_document_id}|${row.numero_boite}`;
        const selectionSuffix = `${row.numero_boite}|${row.annee || 'Sans année'}`;
        if (!selectedKeys.has(`${row.type_document_id}|${selectionSuffix}`) && !selectedKeys.has(`${row.type_nom}|${selectionSuffix}`)) return;

        if (!recordsByBox.has(key)) {
          recordsByBox.set(key, {
            numero_boite: row.numero_boite,
            agence_nom: row.agence_nom || hierarchy?.agence.nom || '',
            type_document: row.type_nom || '',
            annee: row.annee || '',
            metaValues: {},
            __metaFields: [],
            __agenceId: String(selectedAgenceId),
            __typeId: String(row.type_document_id),
          });
        }

        const record = recordsByBox.get(key);
        record[row.name] = row.value ?? '';
        record.metaValues[row.name] = row.value ?? '';
        record.__metaFields.push({
          id: row.meta_field_id || row.id || 0,
          name: row.name,
          label: row.label || row.name,
          field_type: row.field_type || 'text',
        });
      });

      recordsByBox.forEach(record => {
        const label = labels.find(label => label.numero_boite === String(record.numero_boite) && String(label.type_document_id) === record.__typeId);
        if (label) Object.assign(record, labelToRecord(label), { metaValues: label.metaValues });
      });
      const storedBoxes = Array.from(recordsByBox.values()).map((record: any) => ({
        boxNumber: record.numero_boite,
        records: [record],
        year: record.annee,
      }));

      if (storedBoxes.length === 0) {
        setToast({ message: 'Aucune valeur enregistrée n’a été trouvée pour cette sélection', type: 'error' });
        return;
      }

      boxes = storedBoxes;
    } catch (error) {
      setToast({ message: 'Impossible de charger les données enregistrées pour l’impression', type: 'error' });
      return;
    }

    // Chaque sélection peut contenir un type différent. Les champs doivent
    // donc être tirés des boîtes sélectionnées, et non du premier type chargé.
    const storedFields = [...new Set(boxes.flatMap(box =>
      box.records.flatMap(record => Object.keys(record).filter(key =>
        !key.startsWith('_') && !['metaValues', '__metaFields', 'numero_boite', 'agence_nom', 'type_document', 'caissiers', 'annee'].includes(key)
      ))
    ))];
    const fieldsToUse = ['numero_boite', ...storedFields];
    const years = [...new Set(boxes.map(box => box.year).filter(Boolean))] as string[];
    setSelectedPrintYears(years);
    
    setPrintModal({
      isOpen: true,
      boxes,
      title,
      level,
      visibleFields: visibleFields.filter(field => fieldsToUse.includes(field)),
      fields: fieldsToUse,
      metaFields: fieldsToUse.map(name =>
        boxes.flatMap(box => box.records.flatMap(record => record.__metaFields || []))
          .find(field => field.name === name) || { id: 0, name, label: name, field_type: 'text' }
      ),
    });
    logFrontendPerf('agency-print-data-preparation', perfNow() - preparationStartedAt, {
      selectedBoxes: selectedBoxCount,
      preparedBoxes: boxes.length,
      fields: fieldsToUse.length,
    }, perfId);
  };

  const handleOpenAddBoite = async (typeId: number, typeNom: string) => {
    await loadMetaFields(typeId);
    setCurrentTypeId(typeId);
    setAddModal({
      isOpen: true,
      typeId,
      typeNom,
    });
  };

  const handleLabelSaved = (label: StoredLabel) => {
    setPrintModal(previous => ({ ...previous, boxes: previous.boxes.map(box => {
      const matches = box.records.some(record => String(record.__labelId) === String(label.id) ||
        (!record.__labelId && record.__typeId === String(label.type_document_id) && record.numero_boite === (label.previousNumeroBoite || label.numero_boite)));
      return matches ? { ...box, boxNumber: label.numero_boite, year: label.annee,
        records: box.records.map(record => ({ ...record, ...labelToRecord(label), metaValues: label.metaValues })) } : box;
    }) }));
    setSelectedPrintYears([]);
    if (selectedAgenceId) loadHierarchy(selectedAgenceId);
    setToast({ message: 'Étiquette enregistrée en base', type: 'success' });
  };

  // Arrivée depuis la Recherche : sélectionner le service puis ouvrir l'impression de la boîte demandée.
  useEffect(() => {
    if (searchParams.get('imprimer') !== '1' || demandeImpression.current) return;
    const agenceParam = Number(searchParams.get('agence'));
    if (!agenceParam || agences.length === 0) return;
    if (selectedAgenceId !== agenceParam) {
      setSelectedAgenceId(agenceParam);
      return;
    }
    if (!hierarchy || hierarchy.agence.id !== agenceParam || loading) return;
    const typeParam = searchParams.get('type');
    const boite = searchParams.get('boite');
    const annee = searchParams.get('annee') || '';
    const type = hierarchy.types.find(t => String(t.id) === typeParam);
    demandeImpression.current = true;
    setSearchParams({}, { replace: true });
    if (!type || !boite) {
      setToast({ message: 'Boîte introuvable pour l’impression', type: 'error' });
      return;
    }
    handlePrintBoxes(
      [{ boxNumber: boite, year: annee, records: [{ numero_boite: boite, type_document: type.nom, annee, __typeId: String(type.id) }] }],
      `Boîte ${boite}`,
      'boite',
    );
  }, [searchParams, agences, selectedAgenceId, hierarchy, loading]);

  const handlePrint = () => {
    printWithPerformance('agency-print-modal');
  };

  const handleReset = () => {
    setPrintModal({ isOpen: false, boxes: [], title: '', level: 'agence', visibleFields: [], fields: [], metaFields: [] });
    setSelectedPrintYears([]);
  };

  const togglePrintYear = (year: string) => {
    setSelectedPrintYears(previous =>
      previous.includes(year) ? previous.filter(value => value !== year) : [...previous, year]
    );
  };

  const handleAddBoiteSuccess = () => {
    if (selectedAgenceId) {
      loadHierarchy(selectedAgenceId);
    }
    setToast({ message: 'Boîte ajoutée avec succès', type: 'success' });
  };

  return (
    <div className="w-full">
      {toast && <Toast message={toast.message} type={toast.type} />}

      {vue === 'gestion' && (
        <>
          <div className="mb-6">
            <h1 className="text-3xl font-bold tracking-tight text-primary">Services producteurs</h1>
            <p className="text-base text-muted mt-1">
              Créez et gérez les agences, directions et services producteurs.
            </p>
          </div>
          <AgenceManager />
        </>
      )}

      {vue === 'parcourir' && (
        <>
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight text-primary">Parcourir les boîtes</h1>
        <p className="text-base text-muted mt-1">
          Choisissez un service producteur pour consulter ses boîtes, leur contenu, et imprimer ses étiquettes.
        </p>
      </div>

      <div className="mb-6 flex flex-col md:flex-row gap-4 items-start md:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <ServiceSelectParCategorie
            agences={agences}
            value={selectedAgenceId}
            onChange={(id) => { setSelectedAgenceId(id); if (!id) setHierarchy(null); }}
            detail={(a) => (a.active === false ? "inactif" : "")}
          />
          {loading && (
            <span className="text-muted font-mono text-sm animate-pulse">⏳ Chargement...</span>
          )}
        </div>

      </div>

      {hierarchy && !loading && hierarchy.agence.id === selectedAgenceId && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-muted">Types de documents :</span>
          {hierarchy.types.length === 0 && <span className="font-mono text-xs text-muted">aucun</span>}
          {hierarchy.types.map(t => (
            <span key={t.id} className="font-mono text-xs px-2 py-1 rounded border border-border bg-surface">
              {t.nom} · {t.total_boites} boîtes
            </span>
          ))}
        </div>
      )}

      {hierarchy && !loading && hierarchy.agence.id === selectedAgenceId && (
        <BoxRangeGenerator key={selectedAgenceId} hierarchy={hierarchy} onGenerate={async (boxes, title, level) => {
          setFilters({});
          await handlePrintBoxes(boxes, title, level);
        }} />
      )}

      {hierarchy && !loading && (
        <div className="ui-card ui-card-raised p-6">
          <HierarchyTree
            data={hierarchy}
            onPrintBoxes={handlePrintBoxes}
            onAddBoite={handleOpenAddBoite}
            expandedTypeId={expandedTypeId}
            setExpandedTypeId={setExpandedTypeId}
            expandedAnnee={expandedAnnee}
            setExpandedAnnee={setExpandedAnnee}
            getTypePage={getTypePage}
            setTypePage={setTypePage}
            getAnneePage={getAnneePage}
            setAnneePage={setAnneePage}
            itemsPerPage={itemsPerPage}
            getPaginatedBoites={getPaginatedBoites}
            metaFields={metaFields}
          />
        </div>
      )}

      {!loading && !hierarchy && (
        <div className="ui-card text-center py-12">
          <div className="text-5xl mb-4">📭</div>
          <h3 className="text-lg font-medium text-muted">Aucune donnée</h3>
          <p className="text-sm text-muted/60 font-mono">
            Sélectionnez un service producteur ou importez des données
          </p>
        </div>
      )}


      <PrintModal
        onLabelSaved={handleLabelSaved}
        isOpen={printModal.isOpen}
        onClose={handleReset}
        boxes={printModal.boxes}
        fields={printModal.fields}
        title={printModal.title}
        filename={`Agence_${hierarchy?.agence?.nom || 'inconnue'}`}
        total={printModal.boxes.length}
        sourceTotal={printModal.boxes.length}
        availableYears={[...new Set(printModal.boxes.map(box => box.year).filter(Boolean))] as string[]}
        selectedYears={selectedPrintYears}
        onToggleYear={togglePrintYear}
        onPrint={handlePrint}
        onReset={handleReset}
        visibleFields={printModal.visibleFields}
        metaFields={printModal.metaFields}
      />

      <AddBoiteModal
        isOpen={addModal.isOpen}
        onClose={() => setAddModal({ isOpen: false, typeId: null, typeNom: '' })}
        agenceId={selectedAgenceId}
        typeId={addModal.typeId}
        typeNom={addModal.typeNom}
        metaFields={metaFields}
        onSuccess={handleAddBoiteSuccess}
        loading={loadingMetaFields}
      />
        </>
      )}
    </div>
  );
};

export default AgencePage;
