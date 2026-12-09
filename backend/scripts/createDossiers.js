// Migration : crée la table `dossiers` et la remplit à partir des étiquettes existantes
// (archive_labels.rows_json). Une ligne par dossier de crédit.
// Utilisation : node scripts/createDossiers.js
// Sans danger si relancé : ne reprend que les boîtes qui n'ont pas encore de dossiers.
const { pool } = require("../config/database");
const { ensureSchema } = require("../services/labelService");
const { replaceForLabel } = require("../services/dossierService");

const BATCH = 100;

const migrate = async () => {
  try {
    await ensureSchema(); // crée archive_labels puis dossiers si besoin
    console.log("✅ Table 'dossiers' prête.");

    let lastId = 0, boxes = 0, rows = 0, skipped = 0;
    for (;;) {
      const [labels] = await pool.query(
        `SELECT l.* FROM archive_labels l
         WHERE l.id > ? AND NOT EXISTS (SELECT 1 FROM dossiers d WHERE d.label_id = l.id)
         ORDER BY l.id LIMIT ?`, [lastId, BATCH]);
      if (!labels.length) break;
      for (const label of labels) {
        lastId = label.id;
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          rows += await replaceForLabel(connection, label);
          await connection.commit();
          boxes++;
        } catch (error) {
          await connection.rollback();
          skipped++;
          console.warn(`⚠️ Boîte ${label.numero_boite} (étiquette ${label.id}) ignorée : ${error.message}`);
        } finally { connection.release(); }
      }
      console.log(`… ${boxes} boîtes reprises (${rows} dossiers)`);
    }
    console.log(`✅ Terminé : ${boxes} boîtes, ${rows} dossiers créés${skipped ? `, ${skipped} boîtes ignorées` : ""}.`);
    process.exitCode = skipped ? 1 : 0;
  } catch (error) {
    console.error("❌ Migration impossible :", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
};

migrate();
