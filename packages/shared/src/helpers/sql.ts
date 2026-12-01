/**
 * Escapes PostgreSQL LIKE / ILIKE wildcard characters (\, %, _) to prevent
 * wildcard injection or full-table pattern scans in user search queries.
 */
export function escapeLikePattern(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}
