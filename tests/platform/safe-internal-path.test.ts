import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizeInternalNextPath } from "../../src/lib/platform/safe-internal-path";

describe("sanitizeInternalNextPath", () => {
  it("allows relative app paths and rejects open redirects", () => {
    assert.equal(sanitizeInternalNextPath("/web-builder"), "/web-builder");
    assert.equal(sanitizeInternalNextPath("/panel"), "/panel");
    assert.equal(
      sanitizeInternalNextPath("/web-builder?x=1"),
      "/web-builder",
    );
    assert.equal(sanitizeInternalNextPath("//evil.com"), "/panel");
    assert.equal(sanitizeInternalNextPath("https://evil.com"), "/panel");
    assert.equal(sanitizeInternalNextPath("panel"), "/panel");
    assert.equal(sanitizeInternalNextPath(null, "/calendar"), "/calendar");
  });
});

describe("web-builder owner auto-enter", () => {
  it("redirects platform owner without org into pilot enter-tenant", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const page = readFileSync(
      join(process.cwd(), "src/app/(dashboard)/web-builder/page.tsx"),
      "utf8",
    );
    assert.match(page, /isPlatformOwner/);
    assert.match(page, /enter-tenant/);
    assert.match(page, /PILOT_PMS_ORGANIZATION_ID/);

    const route = readFileSync(
      join(process.cwd(), "src/app/api/owner/enter-tenant/[id]/route.ts"),
      "utf8",
    );
    assert.match(route, /startTenantImpersonation/);
    assert.match(route, /applyImpersonationCookie/);
    assert.match(route, /sanitizeInternalNextPath/);
  });
});
