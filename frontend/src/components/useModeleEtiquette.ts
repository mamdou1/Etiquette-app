import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { getModeleEtiquette, saveModeleEtiquette } from '../services/typeDocumentService';

// Charge le modèle d'étiquette du type et l'applique. Les utilisateurs
// non administrateurs ne peuvent pas le modifier (panneau verrouillé).
export function useModeleEtiquette(typeId: number | null, active: boolean) {
  const { user } = useAuth();
  const { getModele, applyModele } = useSettings();
  const isAdmin = user?.role === 'admin';
  const [existe, setExiste] = useState(false);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setExiste(false);
    setMessage('');
    if (!active || !typeId) return;
    let annule = false;
    getModeleEtiquette(typeId)
      .then((modele) => {
        if (annule || !modele) return;
        applyModele(modele.config);
        setExiste(true);
      })
      .catch(() => { /* pas de modèle lisible : réglages par défaut */ });
    return () => { annule = true; };
  }, [typeId, active]);

  const enregistrer = useCallback(async () => {
    if (!typeId) return;
    setSaving(true);
    setMessage('');
    try {
      await saveModeleEtiquette(typeId, getModele());
      setExiste(true);
      setMessage('Modèle enregistré pour ce type.');
    } catch {
      setMessage('Enregistrement impossible (droits administrateur requis).');
    } finally {
      setSaving(false);
    }
  }, [typeId, getModele]);

  return { locked: !isAdmin, isAdmin, existe, message, saving, enregistrer };
}
