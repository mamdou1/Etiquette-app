const { pool } = require("../config/database");

const CATEGORIES = ["agence", "direction", "service"];

// Catégories dont les services héritent automatiquement d'un type.
// La table se crée toute seule au premier usage.
let categoriesTableReady = null;
const ensureCategoriesTable = () => {
  if (!categoriesTableReady) {
    categoriesTableReady = pool
      .query(
        `CREATE TABLE IF NOT EXISTS type_document_categories (
          type_document_id INT NOT NULL,
          categorie VARCHAR(20) NOT NULL,
          PRIMARY KEY (type_document_id, categorie)
        )`,
      )
      .catch((error) => {
        categoriesTableReady = null;
        throw error;
      });
  }
  return categoriesTableReady;
};

const cleanCategories = (categories) => [
  ...new Set(
    (Array.isArray(categories) ? categories : [])
      .map((c) => String(c).trim().toLowerCase())
      .filter((c) => CATEGORIES.includes(c)),
  ),
];

const TypeDocumentModel = {
  CATEGORIES,

  // ─── Catégories héritées par type ────────────────────────────
  getCategories: async (typeId) => {
    await ensureCategoriesTable();
    const [rows] = await pool.execute(
      "SELECT categorie FROM type_document_categories WHERE type_document_id = ? ORDER BY categorie",
      [typeId],
    );
    return rows.map((r) => r.categorie);
  },

  // Relie le type à tous les services actifs des catégories données (sans doublon).
  linkCategoriesToExistingAgences: async (typeId, categories) => {
    const list = cleanCategories(categories);
    if (!list.length) return 0;
    const marks = list.map(() => "?").join(", ");
    const [result] = await pool.execute(
      `INSERT INTO agence_type_documents (agence_id, type_document_id)
       SELECT a.id, ? FROM agences a
       WHERE a.active = TRUE AND a.categorie IN (${marks})
         AND NOT EXISTS (
           SELECT 1 FROM agence_type_documents atd
           WHERE atd.agence_id = a.id AND atd.type_document_id = ?
         )`,
      [typeId, ...list, typeId],
    );
    return result.affectedRows;
  },

  setCategories: async (typeId, categories) => {
    await ensureCategoriesTable();
    const list = cleanCategories(categories);
    await pool.execute(
      "DELETE FROM type_document_categories WHERE type_document_id = ?",
      [typeId],
    );
    for (const categorie of list) {
      await pool.execute(
        "INSERT INTO type_document_categories (type_document_id, categorie) VALUES (?, ?)",
        [typeId, categorie],
      );
    }
    await TypeDocumentModel.linkCategoriesToExistingAgences(typeId, list);
    return list;
  },

  // Un service nouveau (ou qui change de catégorie) reçoit les types de sa catégorie.
  applyInheritanceToAgence: async (agenceId) => {
    await ensureCategoriesTable();
    const [result] = await pool.execute(
      `INSERT INTO agence_type_documents (agence_id, type_document_id)
       SELECT a.id, c.type_document_id
       FROM agences a
       INNER JOIN type_document_categories c ON c.categorie = a.categorie
       INNER JOIN type_documents td ON td.id = c.type_document_id AND td.active = TRUE
       WHERE a.id = ?
         AND NOT EXISTS (
           SELECT 1 FROM agence_type_documents atd
           WHERE atd.agence_id = a.id AND atd.type_document_id = c.type_document_id
         )`,
      [agenceId],
    );
    return result.affectedRows;
  },
  // ─── Récupérer tous les types ────────────────────────────────
  findAll: async (active = true) => {
    const sql = `
      SELECT DISTINCT td.*, 
        GROUP_CONCAT(DISTINCT a.id) as agence_ids,
        GROUP_CONCAT(DISTINCT a.nom) as agence_noms,
        COUNT(DISTINCT atd.agence_id) as agence_count
      FROM type_documents td
      LEFT JOIN agence_type_documents atd ON td.id = atd.type_document_id
      LEFT JOIN agences a ON atd.agence_id = a.id
      WHERE td.active = ?
      GROUP BY td.id
      ORDER BY td.nom ASC
    `;
    const [rows] = await pool.execute(sql, [active ? 1 : 0]);

    await ensureCategoriesTable();
    const [catRows] = await pool.execute(
      "SELECT type_document_id, categorie FROM type_document_categories ORDER BY categorie",
    );
    const categoriesByType = new Map();
    catRows.forEach((c) => {
      const list = categoriesByType.get(c.type_document_id) || [];
      list.push(c.categorie);
      categoriesByType.set(c.type_document_id, list);
    });

    return rows.map((row) => ({
      ...row,
      agence_ids: row.agence_ids ? row.agence_ids.split(",").map(Number) : [],
      agence_noms: row.agence_noms ? row.agence_noms.split(",") : [],
      categories_heritees: categoriesByType.get(row.id) || [],
    }));
  },

  // ─── Récupérer les types d'une agence ────────────────────────
  findByAgence: async (agenceId, active = true) => {
    const sql = `
      SELECT td.*
      FROM type_documents td
      INNER JOIN agence_type_documents atd ON td.id = atd.type_document_id
      WHERE atd.agence_id = ? AND td.active = ?
      ORDER BY td.nom ASC
    `;
    const [rows] = await pool.execute(sql, [agenceId, active ? 1 : 0]);
    return rows;
  },

  // ─── Récupérer un type par ID ────────────────────────────────
  findById: async (id) => {
    const sql = `
      SELECT td.*, 
        GROUP_CONCAT(DISTINCT a.id) as agence_ids,
        GROUP_CONCAT(DISTINCT a.nom) as agence_noms,
        COUNT(DISTINCT atd.agence_id) as agence_count
      FROM type_documents td
      LEFT JOIN agence_type_documents atd ON td.id = atd.type_document_id
      LEFT JOIN agences a ON atd.agence_id = a.id
      WHERE td.id = ?
      GROUP BY td.id
    `;
    const [rows] = await pool.execute(sql, [id]);

    if (!rows.length) return null;

    const categories_heritees = await TypeDocumentModel.getCategories(id);

    return {
      ...rows[0],
      categories_heritees,
      agence_ids: rows[0].agence_ids
        ? rows[0].agence_ids.split(",").map(Number)
        : [],
      agence_noms: rows[0].agence_noms ? rows[0].agence_noms.split(",") : [],
    };
  },

  // ─── Vérifier si un type existe par nom ──────────────────────
  findByNom: async (nom) => {
    const [rows] = await pool.execute(
      "SELECT * FROM type_documents WHERE nom = ?",
      [nom],
    );
    return rows[0] || null;
  },

  // ─── Créer un type ────────────────────────────────────────────
  create: async (data) => {
    const { nom, code, description, active = true } = data;

    const [result] = await pool.execute(
      `INSERT INTO type_documents
   (nom, code, description, active, created_at, updated_at)
   VALUES (?, ?, ?, ?, NOW(), NOW())`,
      [
        nom.trim(),
        code || nom.trim().toUpperCase(),
        description || null,
        active ? 1 : 0,
      ],
    );
    return TypeDocumentModel.findById(result.insertId);
  },

  // ─── ✅ Affecter un type à des agences ────────────────────────
  assignToAgences: async (typeId, agenceIds, categories) => {
    // 1. Supprimer les anciennes relations
    await pool.execute(
      "DELETE FROM agence_type_documents WHERE type_document_id = ?",
      [typeId],
    );

    // 2. Ajouter les nouvelles relations
    if (agenceIds && agenceIds.length > 0) {
      const values = agenceIds.map((id) => `(${id}, ${typeId})`).join(", ");
      await pool.execute(
        `INSERT INTO agence_type_documents (agence_id, type_document_id) VALUES ${values}`,
      );
    }

    // Les catégories cochées sont mémorisées : les services créés plus tard
    // dans ces catégories recevront le type automatiquement.
    if (categories !== undefined) {
      await TypeDocumentModel.setCategories(typeId, categories);
    }

    return TypeDocumentModel.findById(typeId);
  },

  // ─── Mettre à jour un type ────────────────────────────────────
  update: async (id, data) => {
    const { nom, code, description, active } = data;

    const fields = [];
    const values = [];

    if (nom !== undefined) {
      fields.push("nom = ?");
      values.push(nom.trim());
    }
    if (code !== undefined) {
      fields.push("code = ?");
      values.push(code.trim());
    }
    if (description !== undefined) {
      fields.push("description = ?");
      values.push(description || null);
    }
    if (active !== undefined) {
      fields.push("active = ?");
      values.push(active ? 1 : 0);
    }

    if (fields.length === 0) return null;

    values.push(id);
    await pool.execute(
      `UPDATE type_documents SET ${fields.join(", ")} WHERE id = ?`,
      values,
    );

    return TypeDocumentModel.findById(id);
  },

  // ─── Désactiver un type ──────────────────────────────────────
  softDelete: async (id) => {
    const [result] = await pool.execute(
      "UPDATE type_documents SET active = 0 WHERE id = ?",
      [id],
    );
    return result.affectedRows > 0;
  },

  // ─── Supprimer définitivement ────────────────────────────────
  deletePermanent: async (id) => {
    const [result] = await pool.execute(
      "DELETE FROM type_documents WHERE id = ?",
      [id],
    );
    return result.affectedRows > 0;
  },
};

module.exports = TypeDocumentModel;
