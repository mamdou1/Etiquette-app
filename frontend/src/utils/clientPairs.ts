// Regroupe "N° compte", "N° client" et "Nom client" en un bloc de 2 lignes par enregistrement :
//   N° client : 0100438   N° compte : 454755455555     (les deux en gras)
//   Nom client : SICOMA

const norm = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const NUMBER_WORDS = /^(n|no|num|numero|code|id|ident|identifiant|ref|reference|compte)s?$/;

export const isClientNameField = (name: string) => {
  const key = norm(name);
  return key.includes("client") && key.includes("nom");
};

export const isClientNumberField = (name: string) => {
  const key = norm(name);
  if (!key.includes("client") || key.includes("nom")) return false;
  return NUMBER_WORDS.test(key.replace(/clients?/, ""));
};

/** "N° compte", "Numéro de compte", "Compte"… (mais pas "Nom client" ni "N° compte client"). */
export const isAccountNumberField = (name: string) => {
  const key = norm(name);
  return key.includes("compte") && !key.includes("client") && !key.includes("nom");
};

const clean = (value: unknown) => String(value ?? "").trim();
const SEPARATOR = " : ";
const splitList = (value: string) =>
  value.split(",").map((item) => item.trim()).filter(Boolean);

export interface ClientRecord {
  account: string;
  number: string;
  name: string;
}

/**
 * Construit la liste des enregistrements (compte, numéro client, nom client).
 * 1) Depuis les lignes d'origine de la boîte (appariement exact, ligne par ligne).
 * 2) À défaut, depuis les listes séparées par des virgules, uniquement
 *    si elles ont toutes le même nombre d'éléments (sinon on ne devine pas).
 */
export function buildClientRecords(
  rows: Record<string, unknown>[] | null,
  values: { account?: string; number: string; name: string },
): ClientRecord[] | null {
  const wantAccount = values.account !== undefined;

  if (rows?.length) {
    const keys = Object.keys(rows[0] ?? {});
    const accountKey = wantAccount ? keys.find(isAccountNumberField) : undefined;
    const numberKey = keys.find(isClientNumberField);
    const nameKey = keys.find(isClientNameField);
    if (numberKey && nameKey && (!wantAccount || accountKey)) {
      const seen = new Set<string>();
      const records: ClientRecord[] = [];
      for (const row of rows) {
        const record = {
          account: accountKey ? clean(row[accountKey]) : "",
          number: clean(row[numberKey]),
          name: clean(row[nameKey]),
        };
        const id = `${record.account}|${record.number}|${record.name}`;
        if ((record.account || record.number || record.name) && !seen.has(id)) {
          seen.add(id);
          records.push(record);
        }
      }
      if (records.length) return records;
    }
  }

  const accounts = wantAccount ? splitList(values.account ?? "") : [];
  const numbers = splitList(values.number);
  const names = splitList(values.name);
  const sameLength =
    numbers.length > 0 &&
    numbers.length === names.length &&
    (!wantAccount || accounts.length === numbers.length);
  if (!sameLength) return null;
  return numbers.map((number, index) => ({
    account: wantAccount ? accounts[index] : "",
    number,
    name: names[index],
  }));
}

export interface DisplaySegment {
  text: string;
  bold?: boolean;
}

export interface DisplayLine {
  text: string;
  bold?: boolean;
  /** Ligne affichée un peu plus grand (ex. Nom client). */
  large?: boolean;
  /** Si présent, la ligne est composée de plusieurs morceaux affichés côte à côte. */
  segments?: DisplaySegment[];
}

export interface DisplayField {
  name: string;
  value: string;
  multiline?: boolean;
  /** Un groupe de lignes par enregistrement. */
  groups?: DisplayLine[][];
}

/**
 * Remplace les champs "N° compte" (si affiché), "N° client" et "Nom client"
 * par un seul bloc : un groupe de lignes par enregistrement.
 */
export function mergeClientFields(
  fields: DisplayField[],
  rows: Record<string, unknown>[] | null,
): DisplayField[] {
  const numberField = fields.find((field) => isClientNumberField(field.name));
  const nameField = fields.find((field) => isClientNameField(field.name));
  if (!numberField || !nameField) return fields;
  const accountField = fields.find((field) => isAccountNumberField(field.name));

  const records = buildClientRecords(rows, {
    account: accountField?.value,
    number: numberField.value,
    name: nameField.value,
  });
  if (!records) return fields;

  const groups: DisplayLine[][] = records.map(({ account, number, name }) => {
    const lines: DisplayLine[] = [];
    
    const segments: DisplaySegment[] = [];
    // Ligne 1 : Nom client
    if (name) lines.push({ text: `${nameField.name}${SEPARATOR}${name}`, large: true });
    // Ligne 2 : N° client + N° compte côte à côte, tous deux en gras
    if (number) segments.push({ text: `${numberField.name}${SEPARATOR}${number}`, bold: true });
    if (accountField && account) {
      segments.push({ text: `${accountField.name}${SEPARATOR}${account}`, bold: true });
    }
    if (segments.length) {
      lines.push({ text: segments.map((segment) => segment.text).join("   "), segments });
    }
    
    
    return lines;
  });

  const merged: DisplayField = {
    name: "", // pas d'en-tête : chaque ligne porte déjà son libellé
    value: groups.map((group) => group.map((line) => line.text).join("\n")).join("\n"),
    multiline: true,
    groups,
  };

  const merging = new Set<DisplayField>([numberField, nameField]);
  if (accountField) merging.add(accountField);
  let inserted = false;
  return fields.flatMap((field) => {
    if (!merging.has(field)) return [field];
    if (inserted) return [];
    inserted = true;
    return [merged];
  });
}