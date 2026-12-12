import "server-only";

import {
  WebContentReviewStatus,
  WebMediaCategory,
  WebMediaProvenance,
} from "@prisma/client";
import { db } from "@/lib/db";
import {
  formatMediaFingerprintNote,
  webMediaContentFingerprint,
} from "@/lib/web-builder/web-media-fingerprint";
import {
  assertWebMediaUploadAllowed,
  PROPERTY_GALLERY_MAX_PHOTOS,
} from "@/lib/web-builder/web-media-upload-limits";
import {
  resolveWebMediaObjectStorage,
  uploadWebMediaBufferToObjectStorage,
} from "@/lib/web-builder/web-media-object-storage";
import { findDuplicateTenantWebMedia } from "@/services/web-builder/web-media-import.shared";
import {
  requireOrgId,
  resolveTenantSiteId,
} from "@/services/web-builder/web-media-org";
import {
  setTenantWebMediaAsPropertyCover,
  setTenantWebMediaAsSiteHero,
  syncSitePropertyCoverFromGallery,
} from "@/services/web-builder/web-media.service";

export type WebMediaUploadAssign =
  | "none"
  | "hero"
  | "logo"
  | "property_cover"
  | "property_gallery";

export type UploadTenantWebMediaFileInput = {
  buffer: Buffer;
  fileName: string;
  contentType?: string | null;
  alt?: string | null;
  assign?: WebMediaUploadAssign;
  propertyLinkId?: string | null;
  propertyId?: string | null;
};

export type UploadTenantWebMediaFileResult = {
  id: string;
  url: string;
  category: WebMediaCategory;
  assigned: WebMediaUploadAssign;
  logoUrl?: string;
  heroImageUrl?: string;
  propertyCoverUrl?: string | null;
  propertyId?: string | null;
};

function categoryForAssign(assign: WebMediaUploadAssign): WebMediaCategory {
  switch (assign) {
    case "hero":
      return WebMediaCategory.HERO;
    case "logo":
      return WebMediaCategory.LOGO;
    case "property_cover":
    case "property_gallery":
      return WebMediaCategory.PROPERTY;
    default:
      return WebMediaCategory.GALLERY;
  }
}

export async function setTenantWebMediaAsSiteLogo(mediaId: string) {
  const organizationId = await requireOrgId();
  const row = await db.tenantWebMedia.findFirst({
    where: { id: mediaId, organizationId },
    select: { url: true },
  });
  if (!row) throw new Error("Medio no encontrado");

  const site = await db.tenantWebSite.findUnique({
    where: { organizationId },
    select: { id: true },
  });
  if (!site) throw new Error("Sitio no encontrado");

  await db.tenantWebSite.update({
    where: { id: site.id },
    data: { logoUrl: row.url },
  });

  return { logoUrl: row.url };
}

export async function countPropertyGalleryPhotos(propertyId: string) {
  const organizationId = await requireOrgId();
  return db.tenantWebMedia.count({
    where: {
      organizationId,
      propertyId,
      category: WebMediaCategory.PROPERTY,
    },
  });
}

async function resolvePropertyIdFromLink(
  propertyLinkId: string,
  organizationId: string,
): Promise<string> {
  const link = await db.tenantWebSiteProperty.findFirst({
    where: { id: propertyLinkId, site: { organizationId } },
    select: { propertyId: true },
  });
  if (!link) throw new Error("Alojamiento no encontrado");
  return link.propertyId;
}

/**
 * Uploads the original file bytes to object storage (no re-encode / no resize)
 * and registers TenantWebMedia. Optionally assigns as logo, hero, cover, or gallery.
 */
export async function uploadTenantWebMediaFile(
  input: UploadTenantWebMediaFileInput,
): Promise<UploadTenantWebMediaFileResult> {
  const assign = input.assign ?? "none";
  if (
    (assign === "property_cover" || assign === "property_gallery") &&
    !input.propertyLinkId &&
    !input.propertyId
  ) {
    throw new Error("Selecciona un alojamiento");
  }

  const { contentType, safeFileName } = assertWebMediaUploadAllowed({
    fileName: input.fileName,
    byteLength: input.buffer.byteLength,
    contentType: input.contentType,
  });

  const storage = resolveWebMediaObjectStorage();
  if (!storage.ready) {
    throw new Error(storage.reason);
  }

  const organizationId = await requireOrgId();
  const siteId = await resolveTenantSiteId(organizationId);

  let propertyId = input.propertyId?.trim() || null;
  if (!propertyId && input.propertyLinkId) {
    propertyId = await resolvePropertyIdFromLink(
      input.propertyLinkId,
      organizationId,
    );
  }

  if (assign === "property_gallery" && propertyId) {
    const count = await db.tenantWebMedia.count({
      where: {
        organizationId,
        propertyId,
        category: WebMediaCategory.PROPERTY,
      },
    });
    if (count >= PROPERTY_GALLERY_MAX_PHOTOS) {
      throw new Error(
        `Máximo ${PROPERTY_GALLERY_MAX_PHOTOS} fotos por alojamiento`,
      );
    }
  }

  const fingerprint = webMediaContentFingerprint(input.buffer);

  const duplicate = await findDuplicateTenantWebMedia({
    organizationId,
    url: `fp://${fingerprint}`,
    contentFingerprint: fingerprint,
  });
  if (duplicate) {
    const existing = await db.tenantWebMedia.findFirst({
      where: { id: duplicate.id, organizationId },
      select: { id: true, url: true, category: true, propertyId: true },
    });
    if (!existing) {
      throw new Error("Ya existe un medio con la misma huella en la organización");
    }

    if (assign === "property_gallery" && propertyId) {
      if (existing.propertyId !== propertyId) {
        await db.tenantWebMedia.update({
          where: { id: existing.id },
          data: {
            propertyId,
            category: WebMediaCategory.PROPERTY,
            isPublished: true,
            reviewStatus: WebContentReviewStatus.APPROVED,
          },
        });
      }
    }

    return applyUploadAssignment({
      mediaId: existing.id,
      url: existing.url,
      category: existing.category,
      assign,
      propertyLinkId: input.propertyLinkId,
      propertyId,
    });
  }

  const key = [organizationId, "web-media", `${fingerprint.slice(0, 16)}-${safeFileName}`]
    .join("/");

  const uploaded = await uploadWebMediaBufferToObjectStorage({
    key,
    body: input.buffer,
    contentType,
  });
  if (!uploaded.ok) {
    throw new Error(uploaded.message);
  }

  const category = categoryForAssign(assign);
  const nextSort =
    assign === "property_gallery" && propertyId
      ? await db.tenantWebMedia.count({
          where: {
            organizationId,
            propertyId,
            category: {
              in: [WebMediaCategory.PROPERTY, WebMediaCategory.GALLERY],
            },
          },
        })
      : 0;

  const media = await db.tenantWebMedia.create({
    data: {
      organizationId,
      siteId,
      propertyId:
        assign === "property_gallery" || assign === "property_cover"
          ? propertyId
          : null,
      url: uploaded.publicUrl,
      category,
      alt: input.alt?.trim() || null,
      provenance: WebMediaProvenance.UPLOAD,
      rightsNote: formatMediaFingerprintNote(fingerprint),
      sortOrder: nextSort,
      reviewStatus: WebContentReviewStatus.APPROVED,
      isPublished: true,
    },
    select: { id: true, url: true, category: true },
  });

  return applyUploadAssignment({
    mediaId: media.id,
    url: media.url,
    category: media.category,
    assign,
    propertyLinkId: input.propertyLinkId,
    propertyId,
  });
}

async function applyUploadAssignment(input: {
  mediaId: string;
  url: string;
  category: WebMediaCategory;
  assign: WebMediaUploadAssign;
  propertyLinkId?: string | null;
  propertyId?: string | null;
}): Promise<UploadTenantWebMediaFileResult> {
  const base: UploadTenantWebMediaFileResult = {
    id: input.mediaId,
    url: input.url,
    category: input.category,
    assigned: input.assign,
    propertyId: input.propertyId ?? null,
  };

  if (input.assign === "hero") {
    const result = await setTenantWebMediaAsSiteHero(input.mediaId);
    return { ...base, heroImageUrl: result.heroImageUrl };
  }

  if (input.assign === "logo") {
    const result = await setTenantWebMediaAsSiteLogo(input.mediaId);
    return { ...base, logoUrl: result.logoUrl };
  }

  if (input.assign === "property_cover" && input.propertyLinkId) {
    const result = await setTenantWebMediaAsPropertyCover({
      mediaId: input.mediaId,
      propertyLinkId: input.propertyLinkId,
    });
    return { ...base, propertyCoverUrl: result.customCoverUrl };
  }

  if (input.assign === "property_gallery" && input.propertyId) {
    const synced = await syncSitePropertyCoverFromGallery(input.propertyId);
    return { ...base, propertyCoverUrl: synced.coverUrl };
  }

  return base;
}
