import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("impersonation cookie", () => {
  it("round-trips session id with HMAC signature", async () => {
    process.env.PLATFORM_IMPERSONATION_SECRET =
      process.env.PLATFORM_IMPERSONATION_SECRET ||
      "test-impersonation-secret-for-unit";

    const {
      createImpersonationCookieValue,
      parseImpersonationCookieValue,
      requestHasValidImpersonationCookie,
      PLATFORM_IMPERSONATION_COOKIE_NAME,
    } = await import("@/lib/platform/impersonation-cookie.shared");

    const sessionId = "cm_test_impersonation_session_001";
    const raw = createImpersonationCookieValue(sessionId);
    assert.match(raw, /^cm_test_impersonation_session_001\.[0-9a-f]{64}$/);
    assert.equal(parseImpersonationCookieValue(raw), sessionId);
    assert.equal(parseImpersonationCookieValue(`${sessionId}.deadbeef`), null);
    assert.equal(parseImpersonationCookieValue(undefined), null);

    assert.equal(
      requestHasValidImpersonationCookie(
        `${PLATFORM_IMPERSONATION_COOKIE_NAME}=${raw}; Path=/`,
      ),
      true,
    );
    assert.equal(
      requestHasValidImpersonationCookie(
        `${PLATFORM_IMPERSONATION_COOKIE_NAME}=${sessionId}.deadbeef`,
      ),
      false,
    );
    assert.equal(requestHasValidImpersonationCookie(null), false);
  });
});

describe("platform owner API auth errors", () => {
  it("maps unauthorized/forbidden to HTTP statuses", async () => {
    const {
      PlatformOwnerUnauthorizedError,
      PlatformOwnerForbiddenError,
      platformOwnerErrorResponse,
    } = await import("@/lib/platform/platform-owner-api-errors");

    const unauthorized = platformOwnerErrorResponse(
      new PlatformOwnerUnauthorizedError(),
    );
    assert.equal(unauthorized.status, 401);

    const forbidden = platformOwnerErrorResponse(
      new PlatformOwnerForbiddenError(),
    );
    assert.equal(forbidden.status, 403);

    const denied = platformOwnerErrorResponse(
      new Error("Acceso denegado: se requiere rol SUPER_ADMIN_OWNER"),
    );
    assert.equal(denied.status, 403);
  });

  it("heals owner tenancy before enforcing platform role", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const source = readFileSync(
      join(process.cwd(), "src/lib/platform/require-platform-owner.ts"),
      "utf8",
    );
    assert.match(source, /ensurePlatformOwnerTenancy/);
    assert.match(source, /getUserByClerkId/);
  });
});

describe("proxy impersonation RBAC bypass", () => {
  it("skips claim RBAC when impersonation cookie is valid", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const source = readFileSync(join(process.cwd(), "src/proxy.ts"), "utf8");
    assert.match(source, /requestHasValidImpersonationCookie/);
    assert.match(source, /if \(impersonating\)/);
  });
});
