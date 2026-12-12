import "server-only";

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type WebMediaObjectStorageStatus =
  | {
      ready: true;
      provider: "s3";
      bucket: string;
      region: string;
      publicBaseUrl: string;
    }
  | {
      ready: true;
      provider: "local";
      publicBaseUrl: string;
      rootDir: string;
    }
  | { ready: false; reason: string };

const IMAGE_EXT = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
  ".avif",
  ".svg",
]);

/** Served by Next from /public — relative URLs work on the same origin. */
export const WEB_MEDIA_LOCAL_PUBLIC_PREFIX = "/uploads/web-media";

export function isWebMediaImagePath(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot < 0) return false;
  return IMAGE_EXT.has(lower.slice(dot));
}

function localUploadsDisabled(): boolean {
  const raw = process.env.WEB_BUILDER_DISABLE_LOCAL_UPLOAD?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

function resolveS3Storage(): Extract<
  WebMediaObjectStorageStatus,
  { provider: "s3" }
> | null {
  const bucket = process.env.WEB_BUILDER_S3_BUCKET?.trim();
  const region =
    process.env.WEB_BUILDER_S3_REGION?.trim() ||
    process.env.AWS_REGION?.trim() ||
    process.env.AWS_DEFAULT_REGION?.trim();
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
  const publicBaseUrl =
    process.env.WEB_BUILDER_S3_PUBLIC_BASE_URL?.trim() ||
    (bucket && region ? `https://${bucket}.s3.${region}.amazonaws.com` : "");

  if (!bucket || !region || !accessKeyId || !secretAccessKey || !publicBaseUrl) {
    return null;
  }

  return {
    ready: true,
    provider: "s3",
    bucket,
    region,
    publicBaseUrl: publicBaseUrl.replace(/\/$/, ""),
  };
}

function resolveLocalStorage(): Extract<
  WebMediaObjectStorageStatus,
  { provider: "local" }
> {
  const rootDir = path.join(
    process.cwd(),
    "public",
    "uploads",
    "web-media",
  );
  return {
    ready: true,
    provider: "local",
    publicBaseUrl: WEB_MEDIA_LOCAL_PUBLIC_PREFIX,
    rootDir,
  };
}

/**
 * Prefer S3 when fully configured; otherwise use local /public/uploads
 * so logo/hero/gallery uploads work without AWS credentials.
 */
export function resolveWebMediaObjectStorage(): WebMediaObjectStorageStatus {
  const s3 = resolveS3Storage();
  if (s3) return s3;

  if (localUploadsDisabled()) {
    return {
      ready: false,
      reason:
        "PENDING EXTERNAL: configura WEB_BUILDER_S3_BUCKET, WEB_BUILDER_S3_REGION (o AWS_REGION), AWS_ACCESS_KEY_ID y AWS_SECRET_ACCESS_KEY para subir imágenes (logo, hero, portadas).",
    };
  }

  return resolveLocalStorage();
}

/** Keep object keys inside the uploads root (no path traversal). */
export function sanitizeWebMediaObjectKey(key: string): string {
  return key
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => segment.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^\.+/, ""))
    .filter((segment) => segment.length > 0 && segment !== "." && segment !== "..")
    .join("/");
}

async function uploadWebMediaBufferToLocal(input: {
  key: string;
  body: Buffer;
  rootDir: string;
  publicBaseUrl: string;
}): Promise<{ ok: true; publicUrl: string } | { ok: false; message: string }> {
  try {
    const sanitizedKey = sanitizeWebMediaObjectKey(input.key);
    if (!sanitizedKey) {
      return { ok: false, message: "Nombre de archivo inválido" };
    }

    const absolutePath = path.join(input.rootDir, sanitizedKey);
    const normalizedRoot = path.resolve(input.rootDir);
    const normalizedFile = path.resolve(absolutePath);
    if (
      normalizedFile !== normalizedRoot &&
      !normalizedFile.startsWith(normalizedRoot + path.sep)
    ) {
      return { ok: false, message: "Ruta de archivo inválida" };
    }

    await mkdir(path.dirname(normalizedFile), { recursive: true });
    await writeFile(normalizedFile, input.body);

    const publicUrl = `${input.publicBaseUrl}/${sanitizedKey.split(path.sep).join("/")}`;
    return { ok: true, publicUrl };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Error al guardar imagen local";
    return { ok: false, message };
  }
}

async function uploadWebMediaBufferToS3(input: {
  key: string;
  body: Buffer;
  contentType: string;
  bucket: string;
  region: string;
  publicBaseUrl: string;
}): Promise<{ ok: true; publicUrl: string } | { ok: false; message: string }> {
  try {
    const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
    const client = new S3Client({
      region: input.region,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID!.trim(),
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!.trim(),
      },
    });

    const sanitizedKey = sanitizeWebMediaObjectKey(input.key);
    await client.send(
      new PutObjectCommand({
        Bucket: input.bucket,
        Key: sanitizedKey,
        Body: input.body,
        ContentType: input.contentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );

    const publicUrl = `${input.publicBaseUrl}/${sanitizedKey}`;
    return { ok: true, publicUrl };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Error al subir a object storage";
    if (/Cannot find module|MODULE_NOT_FOUND/i.test(message)) {
      return {
        ok: false,
        message:
          "PENDING EXTERNAL: instala @aws-sdk/client-s3 y configura credenciales S3.",
      };
    }
    return { ok: false, message };
  }
}

export async function uploadWebMediaBufferToObjectStorage(input: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<{ ok: true; publicUrl: string } | { ok: false; message: string }> {
  const storage = resolveWebMediaObjectStorage();
  if (!storage.ready) {
    return { ok: false, message: storage.reason };
  }

  if (storage.provider === "local") {
    return uploadWebMediaBufferToLocal({
      key: input.key,
      body: input.body,
      rootDir: storage.rootDir,
      publicBaseUrl: storage.publicBaseUrl,
    });
  }

  return uploadWebMediaBufferToS3({
    key: input.key,
    body: input.body,
    contentType: input.contentType,
    bucket: storage.bucket,
    region: storage.region,
    publicBaseUrl: storage.publicBaseUrl,
  });
}

export function guessImageContentType(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".avif")) return "image/avif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  return "image/jpeg";
}
