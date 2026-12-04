import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CLERK_SESSION_KEEP_ALIVE_MS,
  collectAuthResidueCookieNames,
  shouldRefreshClerkSessionWhileDocumentHidden,
  shouldShowExistingBrowserSessionBanner,
} from "../../src/lib/auth/session-presence";

describe("session presence — keepalive policy", () => {
  it("refreshes even when the document is hidden (no auto-logout on tab switch)", () => {
    assert.equal(shouldRefreshClerkSessionWhileDocumentHidden(), true);
  });

  it("keep-alive interval stays under typical 60s JWT lifetime", () => {
    assert.ok(CLERK_SESSION_KEEP_ALIVE_MS > 0);
    assert.ok(CLERK_SESSION_KEEP_ALIVE_MS < 60_000);
  });

  it("keepalive component does not hard-skip on document.hidden", () => {
    const source = readFileSync(
      join(process.cwd(), "src/components/providers/clerk-session-keepalive.tsx"),
      "utf8",
    );
    assert.match(source, /shouldRefreshClerkSessionWhileDocumentHidden/);
    assert.doesNotMatch(
      source,
      /visibilityState === "hidden"\) \{\s*return;\s*\}/,
    );
  });
});

describe("session presence — login banner after logout", () => {
  it("hides banner when clearStaleSession (?signed_out=1)", () => {
    assert.equal(
      shouldShowExistingBrowserSessionBanner({
        serverSessionActive: true,
        isSignedIn: true,
        clearStaleSession: true,
      }),
      false,
    );
  });

  it("shows banner for live session without logout flag", () => {
    assert.equal(
      shouldShowExistingBrowserSessionBanner({
        serverSessionActive: true,
        isSignedIn: false,
        clearStaleSession: false,
      }),
      true,
    );
    assert.equal(
      shouldShowExistingBrowserSessionBanner({
        serverSessionActive: false,
        isSignedIn: true,
        clearStaleSession: false,
      }),
      true,
    );
  });

  it("hides banner when nothing is signed in", () => {
    assert.equal(
      shouldShowExistingBrowserSessionBanner({
        serverSessionActive: false,
        isSignedIn: false,
        clearStaleSession: false,
      }),
      false,
    );
  });

  it("login form uses the banner helper", () => {
    const source = readFileSync(
      join(process.cwd(), "src/components/auth/email-password-sign-in-form.tsx"),
      "utf8",
    );
    assert.match(source, /shouldShowExistingBrowserSessionBanner/);
  });
});

describe("session presence — logout residue cookies", () => {
  it("collects UAT, session, and clerk client cookie names", () => {
    const names = collectAuthResidueCookieNames(
      "__client_uat=1; __session=abc; __clerk_db_jwt=x; other=1",
    );
    assert.ok(names.includes("__client_uat"));
    assert.ok(names.includes("__session"));
    assert.ok(names.includes("__clerk_db_jwt"));
    assert.equal(names.includes("other"), false);
  });

  it("full sign-out expires residue before and after Clerk signOut", () => {
    const source = readFileSync(
      join(process.cwd(), "src/lib/auth/full-sign-out.ts"),
      "utf8",
    );
    assert.match(source, /collectAuthResidueCookieNames/);
    assert.match(source, /expireClientUatCookiesInBrowser\(\);\s*try/);
    assert.match(source, /finally \{\s*expireClientUatCookiesInBrowser\(\);/);
  });
});
