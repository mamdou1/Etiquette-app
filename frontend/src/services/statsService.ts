import { api } from './api';

export interface LigneStat {
  agence_id: number;
  agence: string;
  categorie: string;
  type_document_id: number;
  type_document: string;
  annee: string;
  boites: number;
  dossiers: number;
}

export const getStats = async (): Promise<LigneStat[]> => {
  const response = await api.get<{ success: boolean; data: LigneStat[] }>('/stats');
  return response.data.data;
};
