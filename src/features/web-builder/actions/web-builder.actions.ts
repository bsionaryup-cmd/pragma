"use server";

import { WebSiteStatus } from "@prisma/client";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { hasPermission, requirePermission } from "@/lib/auth";
import { PILOT_PMS_ORGANIZATION_ID } from "@/lib/platform/constants.client";
import { requireTenantContext } from "@/lib/platform/tenant-context";
import type { AppUserRole } from "@/types/auth";
import { ensureUrbanovaPilotWebSite } from "@/services/web-builder/ensure-urbanova-pilot.service";
import {
  createTenantWebMedia,
  createTenantWebMediaFromJson,
  deleteTenantWebMedia,
  importWebMediaFromProperties,
  listTenantWebMedia,
  reorderTenantWebMedia,
  setTenantWebMediaAsPropertyCover,
  setTenantWebMediaAsSiteHero,
} from "@/services/web-builder/web-media.service";
import {
  setTenantWebMediaAsSiteLogo,
  uploadTenantWebMediaFile,
  type WebMediaUploadAssign,
} from "@/services/web-builder/web-media-upload.service";

export type { WebMediaUploadAssign };
import { importWebMediaFromZipBuffer } from "@/services/web-builder/web-media-zip-import.service";
import { WEB_MEDIA_UPLOAD_MAX_BYTES } from "@/lib/web-builder/web-media-upload-limits";
import {
  archiveTenantWebPage,
  createTenantWebPage,
  deleteTenantWebPage,
  getOrCreateTenantWebSite,
  getTenantWebSiteAdmin,
  setWebSiteStatus,
  syncSitePropertiesFromOrg,
  updateSitePropertyLink,
  updateTenantWebPage,
  updateTenantWebSite,
} from "@/services/web-builder/web-site.service";
import {
  createWebMediaSchema,
  createWebPageSchema,
  deleteWebPageSchema,
  importWebMediaJsonSchema,
  reorderWebMediaSchema,
  setWebSiteStatusSchema,
  setWebMediaHeroSchema,
  deleteWebMediaSchema,
  setWebMediaLogoSchema,
  setWebMediaPropertyCoverSchema,
  uploadWebMediaAssignSchema,
  updateSitePropertyLinkSchema,
  updateWebPageSchema,
  updateWebSiteSchema,
} from "@/features/web-builder/schemas/web-builder.schema";

type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type WebBuilderHubSite = NonNullable<
  Awaited<ReturnType<typeof getTenantWebSiteAdmin>>
>;
export type WebBuilderHubMedia = Awaited<
  ReturnType<typeof listTenantWebMedia>
>;

function fail(message: string): { ok: false; error: string } {
  return { ok: false, error: message };
}

function actionFail(
  error: unknown,
  fallback: string,
  context?: string,
): { ok: false; error: string } {
  if (isRedirectError(error)) throw error;
  if (context) {
    console.error(`[web-builder] ${context}`, error);
  }
  const message =
    error instanceof Error && error.message.trim()
      ? error.message
      : fallback;
  return fail(message);
}

async function maybeEnsurePilotSite(organizationId: string | null) {
  if (organizationId === PILOT_PMS_ORGANIZATION_ID) {
    await ensureUrbanovaPilotWebSite().catch(() => undefined);
  }
}

export async function loadWebBuilderHubAction(): Promise<
  ActionResult<{
    site: NonNullable<Awaited<ReturnType<typeof getTenantWebSiteAdmin>>>;
    media: Awaited<ReturnType<typeof listTenantWebMedia>>;
    canManage: boolean;
  }>
> {
  try {
    const auth = await requirePermission("website:read");
    const ctx = await requireTenantContext();

    if (!ctx.organizationId) {
      return fail(
        "No hay organización activa. Entra como ADMIN del tenant o impersona un tenant desde Owner.",
      );
    }

    await maybeEnsurePilotSite(ctx.organizationId);
    await getOrCreateTenantWebSite();

    const [site, media] = await Promise.all([
      getTenantWebSiteAdmin(),
      // Include property-linked gallery photos (not only site-level media).
      listTenantWebMedia(),
    ]);

    if (!site) {
      return fail(
        "No se pudo cargar el sitio web del tenant. Revisa migraciones tenant_web_* e intenta de nuevo.",
      );
    }

    const canManage = hasPermission(auth.role as AppUserRole, "website:manage");

    return {
      ok: true,
      data: { site, media, canManage },
    };
  } catch (error) {
    return actionFail(error, "Error al cargar WEB BUILDER", "loadWebBuilderHubAction");
  }
}

export async function updateWebSiteAction(
  input: unknown,
): Promise<ActionResult<{ id: string; slug: string }>> {
  try {
    await requirePermission("website:manage");
    const parsed = updateWebSiteSchema.safeParse(input);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? "Datos inválidos");
    }
    const site = await updateTenantWebSite(parsed.data);
    return { ok: true, data: { id: site.id, slug: site.slug } };
  } catch (error) {
    return actionFail(error, "No se pudo guardar", "updateWebSiteAction");
  }
}

export async function setWebSiteStatusAction(
  input: unknown,
): Promise<ActionResult<{ status: WebSiteStatus }>> {
  try {
    await requirePermission("website:manage");
    const parsed = setWebSiteStatusSchema.safeParse(input);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? "Estado inválido");
    }
    const site = await setWebSiteStatus(parsed.data.status);
    return { ok: true, data: { status: site.status } };
  } catch (error) {
    return actionFail(error, "No se pudo publicar", "setWebSiteStatusAction");
  }
}

export async function updateSitePropertyLinkAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission("website:manage");
    const parsed = updateSitePropertyLinkSchema.safeParse(input);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? "Datos inválidos");
    }
    const link = await updateSitePropertyLink(parsed.data);
    return { ok: true, data: { id: link.id } };
  } catch (error) {
    return actionFail(error, "No se pudo actualizar", "updateSitePropertyLinkAction");
  }
}

export async function createWebMediaAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission("website:manage");
    const parsed = createWebMediaSchema.safeParse(input);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? "URL inválida");
    }
    const media = await createTenantWebMedia(parsed.data);
    return { ok: true, data: { id: media.id } };
  } catch (error) {
    return actionFail(error, "No se pudo crear el medio", "createWebMediaAction");
  }
}

export async function reorderWebMediaAction(
  input: unknown,
): Promise<ActionResult<{ updated: number }>> {
  try {
    await requirePermission("website:manage");
    const parsed = reorderWebMediaSchema.safeParse(input);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? "Orden inválido");
    }
    const result = await reorderTenantWebMedia(parsed.data.updates);
    return { ok: true, data: { updated: result.updated } };
  } catch (error) {
    return actionFail(error, "No se pudo reordenar", "reorderWebMediaAction");
  }
}

export async function setWebMediaHeroAction(
  input: unknown,
): Promise<ActionResult<{ heroImageUrl: string }>> {
  try {
    await requirePermission("website:manage");
    const parsed = setWebMediaHeroSchema.safeParse(input);
    if (!parsed.success) {
      return fail("Medio inválido");
    }
    const result = await setTenantWebMediaAsSiteHero(parsed.data.mediaId);
    return { ok: true, data: result };
  } catch (error) {
    return actionFail(error, "No se pudo asignar hero", "setWebMediaHeroAction");
  }
}

export async function setWebMediaLogoAction(
  input: unknown,
): Promise<ActionResult<{ logoUrl: string }>> {
  try {
    await requirePermission("website:manage");
    const parsed = setWebMediaLogoSchema.safeParse(input);
    if (!parsed.success) {
      return fail("Medio inválido");
    }
    const result = await setTenantWebMediaAsSiteLogo(parsed.data.mediaId);
    return { ok: true, data: result };
  } catch (error) {
    return actionFail(error, "No se pudo asignar logo", "setWebMediaLogoAction");
  }
}

export async function uploadWebMediaFileAction(
  formData: FormData,
): Promise<
  ActionResult<{
    id: string;
    url: string;
    assigned: WebMediaUploadAssign;
    logoUrl?: string;
    heroImageUrl?: string;
    propertyCoverUrl?: string | null;
    propertyId?: string | null;
  }>
> {
  try {
    await requirePermission("website:manage");
    const file = formData.get("file");
    if (!(file instanceof Blob)) {
      return fail("Archivo de imagen requerido");
    }
    if (file.size > WEB_MEDIA_UPLOAD_MAX_BYTES) {
      return fail("La imagen supera 15 MB");
    }

    const assignParsed = uploadWebMediaAssignSchema.safeParse(
      String(formData.get("assign") ?? "none"),
    );
    if (!assignParsed.success) {
      return fail("Asignación inválida");
    }

    const propertyLinkIdRaw = formData.get("propertyLinkId");
    const propertyLinkId =
      typeof propertyLinkIdRaw === "string" && propertyLinkIdRaw.trim()
        ? propertyLinkIdRaw.trim()
        : null;
    const propertyIdRaw = formData.get("propertyId");
    const propertyId =
      typeof propertyIdRaw === "string" && propertyIdRaw.trim()
        ? propertyIdRaw.trim()
        : null;
    const altRaw = formData.get("alt");
    const alt =
      typeof altRaw === "string" && altRaw.trim() ? altRaw.trim() : null;
    const fileName =
      (file instanceof File && file.name) ||
      String(formData.get("fileName") ?? "upload.jpg");

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await uploadTenantWebMediaFile({
      buffer,
      fileName,
      contentType: file.type || null,
      alt,
      assign: assignParsed.data,
      propertyLinkId,
      propertyId,
    });

    return {
      ok: true,
      data: {
        id: result.id,
        url: result.url,
        assigned: result.assigned,
        logoUrl: result.logoUrl,
        heroImageUrl: result.heroImageUrl,
        propertyCoverUrl: result.propertyCoverUrl,
        propertyId: result.propertyId,
      },
    };
  } catch (error) {
    return actionFail(error, "No se pudo subir la imagen", "uploadWebMediaFileAction");
  }
}

export async function deleteWebMediaAction(
  input: unknown,
): Promise<ActionResult<{ ok: true }>> {
  try {
    await requirePermission("website:manage");
    const parsed = deleteWebMediaSchema.safeParse(input);
    if (!parsed.success) {
      return fail("Medio inválido");
    }
    await deleteTenantWebMedia(parsed.data.mediaId);
    return { ok: true, data: { ok: true } };
  } catch (error) {
    return actionFail(error, "No se pudo eliminar la foto", "deleteWebMediaAction");
  }
}

export async function setWebMediaPropertyCoverAction(
  input: unknown,
): Promise<ActionResult<{ id: string; customCoverUrl: string | null }>> {
  try {
    await requirePermission("website:manage");
    const parsed = setWebMediaPropertyCoverSchema.safeParse(input);
    if (!parsed.success) {
      return fail("Datos inválidos");
    }
    const result = await setTenantWebMediaAsPropertyCover(parsed.data);
    return { ok: true, data: result };
  } catch (error) {
    return actionFail(
      error,
      "No se pudo asignar portada",
      "setWebMediaPropertyCoverAction",
    );
  }
}

export async function importWebMediaJsonAction(
  input: unknown,
): Promise<
  ActionResult<{
    created: number;
    skippedDuplicates: number;
    skippedInvalid: number;
  }>
> {
  try {
    await requirePermission("website:manage");
    const parsed = importWebMediaJsonSchema.safeParse(input);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? "JSON inválido");
    }
    const batch = await createTenantWebMediaFromJson({ items: parsed.data.items });
    return {
      ok: true,
      data: {
        created: batch.created.length,
        skippedDuplicates: batch.skippedDuplicates,
        skippedInvalid: batch.skippedInvalid,
      },
    };
  } catch (error) {
    return actionFail(error, "Importación fallida", "importWebMediaJsonAction");
  }
}

export async function importWebMediaZipAction(
  formData: FormData,
): Promise<
  ActionResult<{
    created: number;
    skippedDuplicates: number;
    skippedInvalid: number;
    pendingStorage: number;
    storageReady: boolean;
    storageReason?: string;
    errors: string[];
  }>
> {
  try {
    await requirePermission("website:manage");
    const file = formData.get("file");
    if (!(file instanceof Blob)) {
      return fail("Archivo ZIP requerido");
    }
    if (file.size > 50 * 1024 * 1024) {
      return fail("ZIP demasiado grande (máx. 50 MB)");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await importWebMediaFromZipBuffer(buffer);
    return {
      ok: true,
      data: {
        created: result.created,
        skippedDuplicates: result.skippedDuplicates,
        skippedInvalid: result.skippedInvalid,
        pendingStorage: result.pendingStorage,
        storageReady: result.storageStatus.ready,
        storageReason: result.storageStatus.ready
          ? undefined
          : result.storageStatus.reason,
        errors: result.errors.slice(0, 20),
      },
    };
  } catch (error) {
    return actionFail(error, "ZIP inválido", "importWebMediaZipAction");
  }
}

export async function importFromPropertiesAction(): Promise<
  ActionResult<{ imported: number }>
> {
  try {
    await requirePermission("website:manage");
    const [sync, media] = await Promise.all([
      syncSitePropertiesFromOrg(),
      importWebMediaFromProperties({ overwritePublishedSiteHero: false }),
    ]);
    return {
      ok: true,
      data: {
        imported: media.imported + (sync.added ?? 0),
      },
    };
  } catch (error) {
    return actionFail(error, "Importación fallida", "importFromPropertiesAction");
  }
}

export async function createWebPageAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission("website:manage");
    const parsed = createWebPageSchema.safeParse(input);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? "Datos inválidos");
    }
    const page = await createTenantWebPage(parsed.data);
    return { ok: true, data: { id: page.id } };
  } catch (error) {
    return actionFail(error, "No se pudo crear la página", "createWebPageAction");
  }
}

export async function updateWebPageAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission("website:manage");
    const parsed = updateWebPageSchema.safeParse(input);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? "Datos inválidos");
    }
    const page = await updateTenantWebPage(parsed.data);
    return { ok: true, data: { id: page.id } };
  } catch (error) {
    return actionFail(error, "No se pudo actualizar", "updateWebPageAction");
  }
}

export async function deleteWebPageAction(
  input: unknown,
): Promise<ActionResult<{ id: string; archived: boolean }>> {
  try {
    await requirePermission("website:manage");
    const parsed = deleteWebPageSchema.safeParse(input);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? "Datos inválidos");
    }
    const page = await deleteTenantWebPage(parsed.data.pageId);
    return { ok: true, data: { id: page.id, archived: page.archived } };
  } catch (error) {
    return actionFail(error, "No se pudo eliminar", "deleteWebPageAction");
  }
}

export async function archiveWebPageAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission("website:manage");
    const parsed = deleteWebPageSchema.safeParse(input);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? "Datos inválidos");
    }
    const page = await archiveTenantWebPage(parsed.data.pageId);
    return { ok: true, data: { id: page.id } };
  } catch (error) {
    return actionFail(error, "No se pudo archivar", "archiveWebPageAction");
  }
}