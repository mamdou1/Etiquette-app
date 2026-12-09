// Migration : ajoute la catégorie (agence / direction / service) aux services producteurs.
// Utilisation : node scripts/addCategorieServiceProducteur.js
// Sans danger si relancé : ne fait rien quand la colonne existe déjà.
// Tous les services existants passent en "agence" ; corrigez ensuite les directions
// et services depuis l'écran « Services producteurs ».
const { pool } = require("../config/database");

const migrate = async () => {
  const connection = await pool.getConnection();
  try {
    const [columns] = await connection.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'agences' AND COLUMN_NAME = 'categorie'`,
    );
    if (columns.length) {
      console.log("✅ La colonne 'categorie' existe déjà, rien à faire.");
    } else {
      await connection.query(
        "ALTER TABLE agences ADD COLUMN categorie VARCHAR(20) NOT NULL DEFAULT 'agence' AFTER code",
      );
      console.log("✅ Colonne 'categorie' ajoutée (valeur par défaut : agence).");
    }

    const [indexes] = await connection.query(
      "SHOW INDEX FROM agences WHERE Key_name = 'idx_agences_categorie'",
    );
    if (!indexes.length) {
      await connection.query("CREATE INDEX idx_agences_categorie ON agences(categorie)");
      console.log("✅ Index 'idx_agences_categorie' créé.");
    }
    process.exitCode = 0;
  } catch (error) {
    console.error("❌ Migration impossible :", error.message);
    process.exitCode = 1;
  } finally {
    connection.release();
    await pool.end();
  }
};

migrate();
