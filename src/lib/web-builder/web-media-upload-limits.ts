/** Limits and helpers for original-quality web-builder uploads (Edge/client safe). */

export const WEB_MEDIA_UPLOAD_MAX_BYTES = 15 * 1024 * 1024;

/** Airbnb-like gallery capacity per lodging unit on the public site. */
export const PROPERTY_GALLERY_MAX_PHOTOS = 25;

export const WEB_MEDIA_UPLOAD_ACCEPT =
  "image/jpeg,image/png,image/webp,image/gif,image/avif,image/svg+xml,.jpg,.jpeg,.png,.webp,.gif,.avif,.svg";

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/svg+xml",
]);

const EXT_TO_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
};

export function sanitizeWebMediaUploadFileName(fileName: string): string {
  const base = fileName.split(/[/\\]/).pop()?.trim() || "upload.jpg";
  return base.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 120) || "upload.jpg";
}

export function resolveWebMediaUploadContentType(
  fileName: string,
  declaredType?: string | null,
): string | null {
  const trimmed = declaredType?.trim().toLowerCase() ?? "";
  if (trimmed && ALLOWED_MIME.has(trimmed)) return trimmed;

  const lower = fileName.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot < 0) return null;
  return EXT_TO_MIME[lower.slice(dot)] ?? null;
}

export function assertWebMediaUploadAllowed(input: {
  fileName: string;
  byteLength: number;
  contentType?: string | null;
}): { contentType: string; safeFileName: string } {
  if (input.byteLength <= 0) {
    throw new Error("Archivo vacío");
  }
  if (input.byteLength > WEB_MEDIA_UPLOAD_MAX_BYTES) {
    throw new Error("La imagen supera 15 MB (se conserva calidad original, máx. 15 MB)");
  }

  const safeFileName = sanitizeWebMediaUploadFileName(input.fileName);
  const contentType = resolveWebMediaUploadContentType(
    safeFileName,
    input.contentType,
  );
  if (!contentType) {
    throw new Error("Formato no soportado. Usa JPG, PNG, WebP, GIF, AVIF o SVG.");
  }

  return { contentType, safeFileName };
}
