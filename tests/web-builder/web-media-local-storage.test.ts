import assert from "node:assert/strict";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";

describe("web media local storage fallback", () => {
  it("resolves local provider when S3 env is absent", async () => {
    const prev = {
      bucket: process.env.WEB_BUILDER_S3_BUCKET,
      region: process.env.WEB_BUILDER_S3_REGION,
      awsRegion: process.env.AWS_REGION,
      access: process.env.AWS_ACCESS_KEY_ID,
      secret: process.env.AWS_SECRET_ACCESS_KEY,
      disable: process.env.WEB_BUILDER_DISABLE_LOCAL_UPLOAD,
    };

    delete process.env.WEB_BUILDER_S3_BUCKET;
    delete process.env.WEB_BUILDER_S3_REGION;
    delete process.env.AWS_REGION;
    delete process.env.AWS_DEFAULT_REGION;
    delete process.env.AWS_ACCESS_KEY_ID;
    delete process.env.AWS_SECRET_ACCESS_KEY;
    delete process.env.WEB_BUILDER_DISABLE_LOCAL_UPLOAD;

    const { resolveWebMediaObjectStorage, sanitizeWebMediaObjectKey } =
      await import("../../src/lib/web-builder/web-media-object-storage");

    const status = resolveWebMediaObjectStorage();
    assert.equal(status.ready, true);
    if (!status.ready) throw new Error("expected ready");
    assert.equal(status.provider, "local");
    assert.equal(status.publicBaseUrl, "/uploads/web-media");
    assert.equal(
      sanitizeWebMediaObjectKey("../../etc/passwd"),
      "etc/passwd",
    );

    if (prev.bucket === undefined) delete process.env.WEB_BUILDER_S3_BUCKET;
    else process.env.WEB_BUILDER_S3_BUCKET = prev.bucket;
    if (prev.region === undefined) delete process.env.WEB_BUILDER_S3_REGION;
    else process.env.WEB_BUILDER_S3_REGION = prev.region;
    if (prev.awsRegion === undefined) delete process.env.AWS_REGION;
    else process.env.AWS_REGION = prev.awsRegion;
    if (prev.access === undefined) delete process.env.AWS_ACCESS_KEY_ID;
    else process.env.AWS_ACCESS_KEY_ID = prev.access;
    if (prev.secret === undefined) delete process.env.AWS_SECRET_ACCESS_KEY;
    else process.env.AWS_SECRET_ACCESS_KEY = prev.secret;
    if (prev.disable === undefined) {
      delete process.env.WEB_BUILDER_DISABLE_LOCAL_UPLOAD;
    } else {
      process.env.WEB_BUILDER_DISABLE_LOCAL_UPLOAD = prev.disable;
    }
  });

  it("writes buffer under public/uploads/web-media", async () => {
    delete process.env.WEB_BUILDER_S3_BUCKET;
    delete process.env.WEB_BUILDER_S3_REGION;
    delete process.env.AWS_REGION;
    delete process.env.AWS_ACCESS_KEY_ID;
    delete process.env.AWS_SECRET_ACCESS_KEY;
    delete process.env.WEB_BUILDER_DISABLE_LOCAL_UPLOAD;

    const {
      resolveWebMediaObjectStorage,
      uploadWebMediaBufferToObjectStorage,
    } = await import("../../src/lib/web-builder/web-media-object-storage");

    const status = resolveWebMediaObjectStorage();
    assert.equal(status.ready && status.provider, "local");

    const key = `test-org/web-media/local-fallback-${Date.now()}.txt`;
    const body = Buffer.from("pragma-local-upload");
    const uploaded = await uploadWebMediaBufferToObjectStorage({
      key,
      body,
      contentType: "text/plain",
    });
    assert.equal(uploaded.ok, true);
    if (!uploaded.ok) throw new Error(uploaded.message);

    assert.match(uploaded.publicUrl, /^\/uploads\/web-media\//);
    const absolute = path.join(
      process.cwd(),
      "public",
      uploaded.publicUrl.replace(/^\//, ""),
    );
    const written = await readFile(absolute);
    assert.equal(written.toString("utf8"), "pragma-local-upload");

    await rm(path.dirname(absolute), { recursive: true, force: true }).catch(
      () => undefined,
    );
    await mkdir(path.join(process.cwd(), "public", "uploads", "web-media"), {
      recursive: true,
    }).catch(() => undefined);
  });
});
