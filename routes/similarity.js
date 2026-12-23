/**
 * Vendor-name normalization and similarity helpers.
 *
 * @module routes/similarity
 */

/**
 * Normalizes a vendor name for token and compact-name comparisons.
 *
 * @param {unknown} rawName - Vendor name value to normalize.
 * @returns {string} Lowercase name without punctuation or common business suffixes.
 */
function normalizeVendorName(rawName) {
  return String(rawName || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(store|shop|enterprise|ventures|services|hub|mart|nigeria|ng|ltd)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Converts a vendor name to a compact alphanumeric string.
 *
 * @param {unknown} rawName - Vendor name value to compact.
 * @returns {string} Lowercase alphanumeric name.
 */
function compactAlnum(rawName) {
  return String(rawName || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/**
 * Scores two vendor names using Jaccard similarity of normalized tokens.
 *
 * @param {unknown} a - First vendor name.
 * @param {unknown} b - Second vendor name.
 * @returns {number} Similarity score between 0 and 1.
 */
function tokenJaccardSimilarity(a, b) {
  const setA = new Set(normalizeVendorName(a).split(" ").filter(Boolean));
  const setB = new Set(normalizeVendorName(b).split(" ").filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Calculates the edit distance between two strings.
 *
 * @param {string} a - First string.
 * @param {string} b - Second string.
 * @returns {number} Minimum number of insertions, deletions, and substitutions.
 */
function levenshteinDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, (_, i) => i);
  for (let j = 1; j <= n; j++) {
    let prev = dp[0];
    dp[0] = j;
    for (let i = 1; i <= m; i++) {
      const temp = dp[i];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i] = Math.min(dp[i] + 1, dp[i - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[m];
}

/**
 * Combines character-level and token-level vendor-name similarity.
 *
 * @param {unknown} a - First vendor name.
 * @param {unknown} b - Second vendor name.
 * @returns {number} Highest similarity score between 0 and 1.
 */
function stringSimilarity(a, b) {
  const compactA = compactAlnum(a);
  const compactB = compactAlnum(b);
  if (!compactA || !compactB) return 0;
  if (compactA === compactB) return 1;

  const maxLen = Math.max(compactA.length, compactB.length);
  const editSim = 1 - levenshteinDistance(compactA, compactB) / maxLen;
  const tokenSim = tokenJaccardSimilarity(a, b);
  return Math.max(editSim, tokenSim);
}

/**
 * Fallback duplicate/similarity check with zero PostgreSQL extensions.
 * Fetches candidate rows via SQL, then scores similarity in Node.js.
 *
 * @param {{query: (sql: string, params?: unknown[]) => Promise<{rows: object[]}>}} db
 * Database connection or pool exposing a query method.
 * @param {unknown} name - Vendor name to compare.
 * @param {{excludeVendorId?: unknown, threshold?: number}} [options]
 * Search options.
 * @returns {Promise<Array<object & {name_similarity: number}>}
 * Matching vendor rows ordered by descending similarity.
 */
async function findSimilarVendorsFallback(
  db,
  name,
  { excludeVendorId = null, threshold = 0.72 } = {}
) {
  const trimmed = String(name || "").trim();
  const normalized = normalizeVendorName(trimmed);
  const compact = compactAlnum(trimmed);
  const tokens = normalized.split(" ").filter((t) => t.length >= 3);

  if (!trimmed && !compact) return [];

  const params = [trimmed.toLowerCase(), compact];
  const conditions = [
    `LOWER(TRIM(name)) = $1`,
    `REGEXP_REPLACE(LOWER(name), '[^a-z0-9]+', '', 'g') = $2`
  ];

  // Broaden SQL candidates using prefix/token ILIKE so we don't scan blindly
  if (compact.length >= 3) {
    params.push(`${compact.slice(0, 3)}%`);
    conditions.push(
      `REGEXP_REPLACE(LOWER(name), '[^a-z0-9]+', '', 'g') LIKE $${params.length}`
    );
  }

  for (const token of tokens.slice(0, 3)) {
    params.push(`%${token}%`);
    conditions.push(`LOWER(name) LIKE $${params.length}`);
  }

  let excludeSql = "";
  if (excludeVendorId) {
    params.push(String(excludeVendorId).trim());
    excludeSql = `AND id <> $${params.length}`;
  }

  const { rows } = await db.query(
    `
    SELECT
      id,
      name,
      category,
      student_id,
      created_at
    FROM vendors
    WHERE (${conditions.join(" OR ")})
    ${excludeSql}
    ORDER BY created_at ASC
    LIMIT 100
    `,
    params
  );

  return rows
    .map((row) => {
      const isExactCompact = compactAlnum(row.name) === compact;
      const score = isExactCompact ? 1 : stringSimilarity(trimmed, row.name);
      return {
        ...row,
        name_similarity: Number(score.toFixed(3))
      };
    })
    .filter((row) => row.name_similarity >= threshold)
    .sort((a, b) => b.name_similarity - a.name_similarity)
    .slice(0, 5);
}

function normalizeVendorName(rawName) {
  return String(rawName || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(store|shop|enterprise|ventures|services|hub|mart|nigeria|ng|ltd)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Checks if another vendor already has an exact, normalized, or trigram-similar name.
 * Pass `excludeVendorId` when editing in PATCH /vendors/:id so a vendor does not match itself.
 *
 * @param {{query: (sql: string, params?: unknown[]) => Promise<{rows: object[]}>}} db
 * Database connection or pool exposing a query method.
 * @param {unknown} name - Vendor name to compare.
 * @param {{excludeVendorId?: unknown, threshold?: number}} [options]
 * Search options.
 * @returns {Promise<object[]>} Matching vendor rows ordered by descending similarity.
 */
async function findSimilarVendors(db, name, { excludeVendorId = null, threshold = 0.45 } = {}) {
  const trimmed = String(name || "").trim();
  const normalized = normalizeVendorName(trimmed);
  if (!trimmed && !normalized) return [];

  const params = [trimmed, normalized, threshold];
  let excludeClause = "";
  if (excludeVendorId) {
    params.push(String(excludeVendorId).trim());
    excludeClause = `AND id <> $${params.length}`;
  }

  const { rows } = await db.query(
    `
    SELECT
      id,
      name,
      category,
      student_id,
      similarity(LOWER(name), LOWER($1)) AS name_similarity
    FROM vendors
    WHERE (
      LOWER(TRIM(name)) = LOWER($1)
      OR REGEXP_REPLACE(LOWER(name), '[^a-z0-9]+', '', 'g') = REGEXP_REPLACE(LOWER($2), '[^a-z0-9]+', '', 'g')
      OR similarity(LOWER(name), LOWER($1)) >= $3
    )
    ${excludeClause}
    ORDER BY name_similarity DESC, created_at ASC
    LIMIT 5
    `,
    params
  );

  return rows;
}

module.exports = { findSimilarVendorsFallback, findSimilarVendors };