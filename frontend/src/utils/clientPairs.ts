// Regroupe "numéro client" et "nom client" en lignes "numéro : nom".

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

const clean = (value: unknown) => String(value ?? "").trim();
const SEPARATOR = " : ";
const formatLine = (number: string, name: string) =>
  number && name ? `${number}${SEPARATOR}${name}` : number || name;

/**
 * Construit les lignes "numéro : nom".
 * 1) Depuis les lignes d'origine de la boîte (appariement exact, ligne par ligne).
 * 2) À défaut, depuis les deux listes séparées par des virgules, uniquement
 *    si elles ont le même nombre d'éléments (sinon on ne devine pas).
 */
export function buildClientLines(
  rows: Record<string, unknown>[] | null,
  numberValue: string,
  nameValue: string,
): string[] | null {
  if (rows?.length) {
    const keys = Object.keys(rows[0] ?? {});
    const numberKey = keys.find(isClientNumberField);
    const nameKey = keys.find(isClientNameField);
    if (numberKey && nameKey) {
      const seen = new Set<string>();
      const lines: string[] = [];
      for (const row of rows) {
        const line = formatLine(clean(row[numberKey]), clean(row[nameKey]));
        if (line && !seen.has(line)) {
          seen.add(line);
          lines.push(line);
        }
      }
      if (lines.length) return lines;
    }
  }

  const numbers = numberValue.split(",").map((item) => item.trim()).filter(Boolean);
  const names = nameValue.split(",").map((item) => item.trim()).filter(Boolean);
  if (numbers.length > 0 && numbers.length === names.length) {
    return numbers.map((number, index) => formatLine(number, names[index]));
  }
  return null;
}

export interface DisplayField {
  name: string;
  value: string;
  multiline?: boolean;
}

/** Remplace les champs "numéro client" + "nom client" par un seul champ multi-lignes. */
export function mergeClientFields(
  fields: DisplayField[],
  rows: Record<string, unknown>[] | null,
): DisplayField[] {
  const numberField = fields.find((field) => isClientNumberField(field.name));
  const nameField = fields.find((field) => isClientNameField(field.name));
  if (!numberField || !nameField) return fields;

  const lines = buildClientLines(rows, numberField.value, nameField.value);
  if (!lines) return fields;

  const merged: DisplayField = {
    name: `${numberField.name}${SEPARATOR}${nameField.name}`,
    value: lines.join("\n"),
    multiline: true,
  };
  let inserted = false;
  return fields.flatMap((field) => {
    if (field !== numberField && field !== nameField) return [field];
    if (inserted) return [];
    inserted = true;
    return [merged];
  });
}
