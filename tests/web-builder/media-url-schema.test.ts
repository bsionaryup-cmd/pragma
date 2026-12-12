import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { updateWebSiteSchema } from "../../src/features/web-builder/schemas/web-builder.schema";

describe("web builder media URL schema", () => {
  it("accepts local /uploads paths and absolute http(s) URLs for logo/hero", () => {
    const local = updateWebSiteSchema.safeParse({
      logoUrl: "/uploads/web-media/org/logo.png",
      heroImageUrl: "/uploads/web-media/org/hero.jpg",
    });
    assert.equal(local.success, true);
    if (local.success) {
      assert.equal(local.data.logoUrl, "/uploads/web-media/org/logo.png");
      assert.equal(local.data.heroImageUrl, "/uploads/web-media/org/hero.jpg");
    }

    const remote = updateWebSiteSchema.safeParse({
      logoUrl: "https://cdn.example.com/logo.png",
    });
    assert.equal(remote.success, true);

    const empty = updateWebSiteSchema.safeParse({ logoUrl: "" });
    assert.equal(empty.success, true);
    if (empty.success) assert.equal(empty.data.logoUrl, null);
  });

  it("rejects unsafe or non-http schemes", () => {
    assert.equal(
      updateWebSiteSchema.safeParse({ logoUrl: "/uploads/../secret" }).success,
      false,
    );
    assert.equal(
      updateWebSiteSchema.safeParse({ logoUrl: "javascript:alert(1)" }).success,
      false,
    );
    assert.equal(
      updateWebSiteSchema.safeParse({ logoUrl: "ftp://files.example/a.png" })
        .success,
      false,
    );
  });

  it("allows color-only updates without touching logoUrl", () => {
    const parsed = updateWebSiteSchema.safeParse({
      primaryColor: "#1F1F1F",
      accentColor: "#6E7862",
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.logoUrl, undefined);
      assert.equal(parsed.data.heroImageUrl, undefined);
    }
  });
});
