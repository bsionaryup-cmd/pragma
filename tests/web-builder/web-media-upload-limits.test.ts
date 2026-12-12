import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertWebMediaUploadAllowed,
  PROPERTY_GALLERY_MAX_PHOTOS,
  sanitizeWebMediaUploadFileName,
  WEB_MEDIA_UPLOAD_MAX_BYTES,
} from "../../src/lib/web-builder/web-media-upload-limits";

describe("web media upload limits", () => {
  it("sanitizes filenames", () => {
    assert.equal(
      sanitizeWebMediaUploadFileName("../../weird name (1).JPG"),
      "weird-name-1-.JPG",
    );
  });

  it("accepts common image types without rewriting bytes", () => {
    const jpg = assertWebMediaUploadAllowed({
      fileName: "hero.jpg",
      byteLength: 1024,
      contentType: "image/jpeg",
    });
    assert.equal(jpg.contentType, "image/jpeg");

    const png = assertWebMediaUploadAllowed({
      fileName: "logo.PNG",
      byteLength: 2048,
      contentType: "",
    });
    assert.equal(png.contentType, "image/png");
  });

  it("rejects oversized and invalid files", () => {
    assert.throws(
      () =>
        assertWebMediaUploadAllowed({
          fileName: "big.jpg",
          byteLength: WEB_MEDIA_UPLOAD_MAX_BYTES + 1,
          contentType: "image/jpeg",
        }),
      /15 MB/,
    );
    assert.throws(
      () =>
        assertWebMediaUploadAllowed({
          fileName: "notes.pdf",
          byteLength: 100,
          contentType: "application/pdf",
        }),
      /Formato no soportado/,
    );
  });
});

describe("web builder hub upload wiring", () => {
  it("exposes original upload action and pragmatic primary sections", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const actions = readFileSync(
      join(process.cwd(), "src/features/web-builder/actions/web-builder.actions.ts"),
      "utf8",
    );
    const hub = readFileSync(
      join(process.cwd(), "src/features/web-builder/components/web-builder-hub.tsx"),
      "utf8",
    );
    const upload = readFileSync(
      join(process.cwd(), "src/services/web-builder/web-media-upload.service.ts"),
      "utf8",
    );
    const serialize = readFileSync(
      join(process.cwd(), "src/lib/web-builder/serialize-public-site.ts"),
      "utf8",
    );
    const publicSite = readFileSync(
      join(
        process.cwd(),
        "src/modules/web-builder/templates/urban-boutique/urban-boutique-site.tsx",
      ),
      "utf8",
    );

    assert.equal(PROPERTY_GALLERY_MAX_PHOTOS, 25);
    assert.match(actions, /uploadWebMediaFileAction/);
    assert.match(actions, /deleteWebMediaAction/);
    assert.match(upload, /property_gallery/);
    assert.match(upload, /PROPERTY_GALLERY_MAX_PHOTOS/);
    assert.match(hub, /PRIMARY_SECTIONS/);
    assert.match(hub, /Hero y marca/);
    assert.match(hub, /PropertyGalleryEditor/);
    assert.match(hub, /Opciones técnicas/);
    assert.match(hub, /logoUrlDirty/);
    assert.match(hub, /Only touch logoUrl/);
    assert.match(serialize, /galleryImageUrls/);
    assert.match(serialize, /stale property\.coverImageUrl/);
    assert.match(publicSite, /galleryImages/);

    const galleryEditor = readFileSync(
      join(
        process.cwd(),
        "src/features/web-builder/components/property-gallery-editor.tsx",
      ),
      "utf8",
    );
    assert.match(galleryEditor, /Arrastra fotos aquí/);
    assert.match(galleryEditor, /safeIndex \+ 1/);
    assert.match(galleryEditor, /createObjectURL/);
    assert.match(galleryEditor, /setWebMediaPropertyCoverAction/);
    assert.match(galleryEditor, /#1 = portada/);

    const mediaService = readFileSync(
      join(process.cwd(), "src/services/web-builder/web-media.service.ts"),
      "utf8",
    );
    assert.match(mediaService, /syncSitePropertyCoverFromGallery/);
  });
});
