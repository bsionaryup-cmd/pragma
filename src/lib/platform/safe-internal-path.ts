/**
 * Allow only same-origin relative paths for post-impersonation redirects.
 */
export function sanitizeInternalNextPath(
  raw: string | null | undefined,
  fallback = "/panel",
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//")) return fallback;
  if (trimmed.includes("://")) return fallback;
  if (trimmed.includes("\\")) return fallback;
  // Drop query/hash from attacker-controlled next; caller can append safely.
  const pathOnly = trimmed.split(/[?#]/, 1)[0] ?? fallback;
  if (!pathOnly.startsWith("/") || pathOnly.startsWith("//")) return fallback;
  return pathOnly || fallback;
}
