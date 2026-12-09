// Migration : ajoute à la table `dossiers` les colonnes de conservation
// (statut_pret, date_cloture, cloture_source) et lit les dates de clôture déjà présentes
// dans les fichiers importés. Utilisation : node scripts/addConservationDossiers.js
// Sans danger si relancé : ne touche ni aux saisies manuelles ni aux dossiers déjà renseignés.
const { pool } = require("../config/database");
const { ensureSchema } = require("../services/labelService");
const { extractConservation } = require("../services/dossierService");

const BATCH = 1000;

const migrate = async () => {
  try {
    await ensureSchema(); // ajoute les colonnes manquantes à `dossiers`
    console.log("✅ Colonnes de conservation prêtes.");

    let lastId = 0, scanned = 0, filled = 0;
    for (;;) {
      const [rows] = await pool.query(
        `SELECT id, data FROM dossiers WHERE id > ? AND cloture_source IS NULL ORDER BY id LIMIT ?`, [lastId, BATCH]);
      if (!rows.length) break;
      for (const row of rows) {
        lastId = row.id; scanned++;
        let data;
        try { data = JSON.parse(row.data); } catch { continue; }
        const { statut, cloture } = extractConservation(data);
        if (!statut && !cloture) continue;
        await pool.query("UPDATE dossiers SET statut_pret = ?, date_cloture = ?, cloture_source = 'import' WHERE id = ?", [statut, cloture, row.id]);
        filled++;
      }
      console.log(`… ${scanned} dossiers examinés, ${filled} renseignés`);
    }
    console.log(`✅ Terminé : ${filled} dossiers sur ${scanned} ont une date de clôture ou un statut.`);
    const [[{ known }]] = await pool.query("SELECT COUNT(*) AS known FROM dossiers WHERE date_cloture IS NOT NULL");
    if (!known && scanned) console.log("ℹ️ Aucune colonne « date de clôture » reconnue dans vos fichiers : la saisie se fera à la main ou par l'interface bancaire.");
  } catch (error) {
    console.error("❌ Migration impossible :", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
};

migrate();
