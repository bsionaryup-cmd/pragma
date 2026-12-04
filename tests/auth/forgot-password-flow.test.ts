import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_POST_LOGIN_PATH } from "../../src/lib/auth/auth-paths";
import { resolveForgotPasswordRedirectPath } from "../../src/lib/auth/forgot-password-redirect";

describe("resolveForgotPasswordRedirectPath", () => {
  it("defaults to /post-login so Owner vs tenant home is resolved server-side", () => {
    assert.equal(resolveForgotPasswordRedirectPath(null), APP_POST_LOGIN_PATH);
    assert.equal(resolveForgotPasswordRedirectPath(undefined), APP_POST_LOGIN_PATH);
  });

  it("keeps safe app destinations", () => {
    assert.equal(resolveForgotPasswordRedirectPath("/panel"), "/panel");
    assert.equal(
      resolveForgotPasswordRedirectPath("/owner-dashboard"),
      "/owner-dashboard",
    );
  });

  it("rejects auth-surface next values that would loop", () => {
    assert.equal(resolveForgotPasswordRedirectPath("/login"), APP_POST_LOGIN_PATH);
    assert.equal(
      resolveForgotPasswordRedirectPath("/forgot-password"),
      APP_POST_LOGIN_PATH,
    );
    assert.equal(resolveForgotPasswordRedirectPath("/sign-in"), APP_POST_LOGIN_PATH);
  });
});

describe("forgot-password form wiring", () => {
  it("settles session after submitPassword and uses post-login redirect helper", () => {
    const source = readFileSync(
      join(
        process.cwd(),
        "src/components/auth/email-password-forgot-password-form.tsx",
      ),
      "utf8",
    );
    assert.match(source, /settleClerkSessionThenGo/);
    assert.match(source, /resolveForgotPasswordRedirectPath/);
    assert.match(source, /resetPasswordEmailCode\.submitPassword/);
    assert.match(source, /signOutOfOtherSessions:\s*true/);
    assert.match(source, /navigate:\s*async \(\) => undefined/);
  });
});

describe("change password in settings", () => {
  it("settings profile includes ChangePasswordForm security section", () => {
    const settings = readFileSync(
      join(process.cwd(), "src/components/settings/settings-view.tsx"),
      "utf8",
    );
    assert.match(settings, /ChangePasswordForm/);
    assert.match(settings, /id="security"/);
    assert.match(settings, /"security"/);
  });

  it("ChangePasswordForm uses Clerk updatePassword", () => {
    const source = readFileSync(
      join(process.cwd(), "src/components/auth/change-password-form.tsx"),
      "utf8",
    );
    assert.match(source, /user\.updatePassword/);
    assert.match(source, /signOutOfOtherSessions:\s*true/);
    assert.match(source, /\/forgot-password/);
  });
});
