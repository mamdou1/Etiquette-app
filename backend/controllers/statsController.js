const { pool } = require('../config/database');
const { ensureSchema } = require('../services/labelService');

// ─── GET /api/stats ───────────────────────────────────────────
// Une ligne par service producteur × type de document × année :
// nombre de boîtes (étiquettes) et nombre de dossiers réellement enregistrés.
const getStats = async (req, res) => {
  try {
    await ensureSchema(); // crée les tables labels / dossiers si besoin
    const [rows] = await pool.query(
      `SELECT a.id AS agence_id, a.nom AS agence, a.categorie,
              td.id AS type_document_id, td.nom AS type_document,
              l.annee,
              COUNT(DISTINCT l.id) AS boites,
              COUNT(d.id) AS dossiers
       FROM archive_labels l
       JOIN agences a ON a.id = l.agence_id
       JOIN type_documents td ON td.id = l.type_document_id
       LEFT JOIN dossiers d ON d.label_id = l.id
       GROUP BY a.id, a.nom, a.categorie, td.id, td.nom, l.annee
       ORDER BY a.nom ASC, td.nom ASC, l.annee ASC`
    );

    const data = rows.map((row) => ({
      agence_id: row.agence_id,
      agence: row.agence,
      categorie: row.categorie || 'agence',
      type_document_id: row.type_document_id,
      type_document: row.type_document,
      annee: row.annee || '',
      boites: Number(row.boites),
      dossiers: Number(row.dossiers),
    }));

    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('❌ getStats error:', error);
    res.status(500).json({ success: false, message: 'Impossible de calculer les statistiques.' });
  }
};

module.exports = { getStats };
