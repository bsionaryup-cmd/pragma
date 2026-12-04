import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  getSignInFlowErrorMessage,
  incompleteSignInStatusMessage,
  isAlreadySignedInAuthError,
} from "../../src/lib/clerk-auth-errors";
import {
  isPasswordAcceptedPendingVerification,
  resolvePasswordSignInOutcome,
} from "../../src/lib/auth/password-sign-in-outcome";

describe("resolvePasswordSignInOutcome", () => {
  it("finalizes when password produced a complete sign-in", () => {
    assert.deepEqual(resolvePasswordSignInOutcome("complete"), {
      action: "finalize",
    });
  });

  it("routes client trust / 2FA to verification (password was accepted)", () => {
    assert.deepEqual(resolvePasswordSignInOutcome("needs_client_trust"), {
      action: "verification",
      reason: "client_trust",
    });
    assert.deepEqual(resolvePasswordSignInOutcome("needs_second_factor"), {
      action: "verification",
      reason: "second_factor",
    });
    assert.equal(isPasswordAcceptedPendingVerification("needs_client_trust"), true);
    assert.equal(isPasswordAcceptedPendingVerification("complete"), false);
  });

  it("does not treat trust as a bad-password error message", () => {
    const trust = incompleteSignInStatusMessage("needs_client_trust");
    assert.match(trust, /contraseña es correcta/i);
    assert.doesNotMatch(trust, /incorrectos/i);

    const mfa = incompleteSignInStatusMessage("needs_second_factor");
    assert.match(mfa, /contraseña es correcta/i);
  });

  it("surfaces reset-password and unknown statuses as explicit errors", () => {
    assert.equal(
      resolvePasswordSignInOutcome("needs_new_password").action,
      "error",
    );
    assert.equal(resolvePasswordSignInOutcome("needs_first_factor").action, "error");
  });
});

describe("password error localization", () => {
  it("maps strategy_for_user_invalid to code/password-reset guidance", () => {
    const message = getSignInFlowErrorMessage(
      { error: { code: "strategy_for_user_invalid", message: "x", longMessage: "x" } as never },
      undefined,
      "fallback",
    );
    assert.match(message, /código al correo|restablece/i);
    assert.doesNotMatch(message, /incorrectos/i);
  });

  it("maps session_exists without calling it a wrong password", () => {
    const message = getSignInFlowErrorMessage(
      { error: { code: "session_exists", message: "already", longMessage: "already" } as never },
      undefined,
      "fallback",
    );
    assert.match(message, /sesión residual/i);
    assert.doesNotMatch(message, /incorrectos/i);
    assert.equal(isAlreadySignedInAuthError({ error: { code: "session_exists" } }), true);
  });

  it("does not over-map generic try-another-method text as wrong password", () => {
    const message = getSignInFlowErrorMessage(
      {
        error: {
          code: "form_identifier_not_found",
          message: "Couldn't find your account. try again, or use another method",
          longMessage: "Couldn't find your account. try again, or use another method",
        } as never,
      },
      undefined,
      "fallback",
    );
    assert.match(message, /No encontramos una cuenta/i);
    assert.doesNotMatch(message, /contraseña incorrectos/i);
  });
});

describe("password form wiring", () => {
  it("uses resolvePasswordSignInOutcome after password()", () => {
    const source = readFileSync(
      join(process.cwd(), "src/components/auth/email-password-sign-in-form.tsx"),
      "utf8",
    );
    assert.match(source, /resolvePasswordSignInOutcome/);
    assert.match(source, /recoverResidualThenRetryPassword/);
    assert.match(source, /else if \(!isSignedIn\)/);
    assert.match(
      source,
      /Clear orphan cookies that make password\(\) fail even with a valid password/,
    );
  });
});
