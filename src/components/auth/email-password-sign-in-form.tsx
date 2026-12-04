"use client";

import { useAuth, useClerk, useSignIn } from "@clerk/nextjs";
import type { SignInFutureResource } from "@clerk/shared/types";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { KeyRound, Mail } from "lucide-react";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSignInFlowErrorMessage, isAlreadySignedInAuthError } from "@/lib/clerk-auth-errors";
import {
  formatResendCooldown,
  isVerificationCodeActive,
  sanitizeAuthRedirectPath,
  VERIFICATION_RESEND_COOLDOWN_MS,
} from "@/lib/auth/verification-flow";
import {
  settleClerkSessionThenGo,
} from "@/lib/auth/post-auth-navigation";
import { expireClientUatCookiesInBrowser } from "@/lib/auth/full-sign-out";
import { APP_POST_LOGIN_PATH } from "@/lib/auth/auth-paths";
import { resolvePasswordSignInOutcome } from "@/lib/auth/password-sign-in-outcome";
import { shouldShowExistingBrowserSessionBanner } from "@/lib/auth/session-presence";

const DEFAULT_POST_AUTH_PATH = APP_POST_LOGIN_PATH;
type Step = "credentials" | "verification";
type VerificationStrategy = "email_code" | "phone_code" | "totp" | "backup_code";
type VerificationReason = "client_trust" | "second_factor" | "first_factor";

type EmailPasswordSignInFormProps = {
  postAuthPath?: string;
  clearStaleSession?: boolean;
  /** When false, hides the PMS sign-up link. Default true. */
  showSignUpLink?: boolean;
  /**
   * Server already saw a Clerk userId. Show Continuar — never auto-navigate
   * (document GET to /panel before cookies settle wipes the session).
   */
  serverSessionActive?: boolean;
};

function requiresSecondFactor(status: SignInFutureResource["status"]): boolean {
  return status === "needs_client_trust" || status === "needs_second_factor";
}

function verificationReason(
  status: SignInFutureResource["status"],
): VerificationReason | null {
  if (status === "needs_client_trust") return "client_trust";
  if (status === "needs_second_factor") return "second_factor";
  return null;
}

function resolveSecondFactorStrategy(
  signIn: SignInFutureResource,
): VerificationStrategy | null {
  const priority: VerificationStrategy[] = [
    "email_code",
    "phone_code",
    "totp",
    "backup_code",
  ];

  for (const strategy of priority) {
    if (signIn.supportedSecondFactors.some((factor) => factor.strategy === strategy)) {
      return strategy;
    }
  }

  return null;
}

function verificationHint(
  strategy: VerificationStrategy,
  email: string,
  reason: VerificationReason | null,
): string {
  if (reason === "first_factor") {
    return `Enviamos un código de acceso a ${email || "tu correo"}.`;
  }
  if (reason === "client_trust") {
    switch (strategy) {
      case "email_code":
        return `Detectamos un nuevo dispositivo. Enviamos un código de verificación a ${email || "tu correo"}.`;
      case "phone_code":
        return "Detectamos un nuevo dispositivo. Enviamos un código de verificación a tu teléfono.";
      default:
        return "Detectamos un nuevo dispositivo. Completa la verificación para continuar.";
    }
  }

  switch (strategy) {
    case "email_code":
      return `Enviamos un código de verificación a ${email || "tu correo"}.`;
    case "phone_code":
      return "Enviamos un código de verificación a tu teléfono.";
    case "totp":
      return "Ingresa el código de 6 dígitos de tu app de autenticación.";
    case "backup_code":
      return "Ingresa uno de tus códigos de respaldo.";
    default:
      return "Completa la verificación para continuar.";
  }
}

function verificationTitle(
  strategy: VerificationStrategy,
  reason: VerificationReason | null,
): string {
  if (reason === "client_trust") {
    return "Confirma tu dispositivo";
  }

  switch (strategy) {
    case "totp":
      return "Verificación en dos pasos";
    case "backup_code":
      return "Código de respaldo";
    default:
      return "Verifica tu acceso";
  }
}

function verificationDescription(
  strategy: VerificationStrategy,
  reason: VerificationReason | null,
): string {
  if (reason === "client_trust") {
    return "Por seguridad, confirma que eres tú con el código enviado a tu correo.";
  }

  switch (strategy) {
    case "totp":
      return "Confirma tu identidad con tu app de autenticación.";
    case "backup_code":
      return "Usa uno de los códigos de respaldo de tu cuenta.";
    default:
      return "Por seguridad, confirma tu identidad con el código enviado a tu correo.";
  }
}

export function EmailPasswordSignInForm({
  postAuthPath = DEFAULT_POST_AUTH_PATH,
  clearStaleSession = false,
  showSignUpLink = true,
  serverSessionActive = false,
}: EmailPasswordSignInFormProps) {
  const searchParams = useSearchParams();
  const emailFromQuery = searchParams.get("email")?.trim().toLowerCase() ?? "";
  const redirectFromQuery =
    searchParams.get("next") ?? searchParams.get("redirect_url");

  const { isLoaded: authLoaded, isSignedIn, getToken } = useAuth();
  const { signOut, setActive, session } = useClerk();
  const { signIn, errors, fetchStatus } = useSignIn();

  const [authBootstrapTimedOut, setAuthBootstrapTimedOut] = useState(false);
  const [step, setStep] = useState<Step>("credentials");
  const [verificationStrategy, setVerificationStrategy] =
    useState<VerificationStrategy | null>(null);
  const [verificationReasonState, setVerificationReasonState] =
    useState<VerificationReason | null>(null);
  const [email, setEmail] = useState(emailFromQuery);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [pending, startTransition] = useTransition();
  const loginSucceededRef = useRef(false);
  const verificationSendStartedRef = useRef(false);
  const restoredVerificationRef = useRef(false);
  const staleSessionCleanupRef = useRef(false);
  const postLogoutResetRef = useRef(false);

  const authBootstrapComplete = authLoaded || authBootstrapTimedOut;

  const clerkReady = authLoaded && Boolean(signIn);
  const isFetching = fetchStatus === "fetching" || pending;
  const normalizedEmail = email.trim().toLowerCase();
  const redirectPath = sanitizeAuthRedirectPath(
    redirectFromQuery ?? postAuthPath,
    DEFAULT_POST_AUTH_PATH,
  );

  useEffect(() => {
    if (resendCooldown <= 0) return;

    const timer = window.setInterval(() => {
      setResendCooldown((current) => (current <= 1 ? 0 : current - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    const timer = window.setTimeout(() => setAuthBootstrapTimedOut(true), 2500);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!authLoaded || !clearStaleSession) return;
    if (staleSessionCleanupRef.current) return;
    staleSessionCleanupRef.current = true;

    expireClientUatCookiesInBrowser();

    if (isSignedIn && !loginSucceededRef.current) {
      // Only after explicit logout (?signed_out=1). Clearing on every /login
      // visit caused a bounce loop: module → login → signOut → login again.
      void signOut().catch(() => {
        // El formulario debe seguir usable aunque falle el cierre residual.
      });
    }
  }, [authLoaded, clearStaleSession, isSignedIn, signOut]);

  useEffect(() => {
    if (!clearStaleSession || !authBootstrapComplete || !signIn) return;
    if (postLogoutResetRef.current) return;
    postLogoutResetRef.current = true;

    setStep("credentials");
    setVerificationStrategy(null);
    setVerificationReasonState(null);
    setCode("");
    setError(null);
    setInfo(null);
    verificationSendStartedRef.current = false;
    restoredVerificationRef.current = false;

    void signIn.reset().catch(() => {
      // El formulario sigue usable aunque falle el reset del flujo previo.
    });
  }, [authBootstrapComplete, clearStaleSession, signIn]);

  useEffect(() => {
    if (!signIn || !authBootstrapComplete || restoredVerificationRef.current) return;
    if (clearStaleSession) return;
    if (!requiresSecondFactor(signIn.status)) return;

    const strategy = resolveSecondFactorStrategy(signIn);
    if (!strategy) return;

    restoredVerificationRef.current = true;
    queueMicrotask(() => {
      setStep("verification");
      setVerificationStrategy(strategy);
      setVerificationReasonState(verificationReason(signIn.status));
      setInfo(
        strategy === "email_code"
          ? `Si ya recibiste un código en ${normalizedEmail || "tu correo"}, ingrésalo abajo. Si no, usa «Reenviar código».`
          : verificationHint(strategy, normalizedEmail, verificationReason(signIn.status)),
      );
    });
  }, [authBootstrapComplete, clearStaleSession, signIn, signIn?.status, normalizedEmail]);

  function startResendCooldown() {
    setResendCooldown(Math.ceil(VERIFICATION_RESEND_COOLDOWN_MS / 1000));
  }

  async function goAfterAuth(path: string = redirectPath) {
    loginSucceededRef.current = true;
    setError(null);
    setInfo("Entrando…");
    await settleClerkSessionThenGo({
      getToken,
      touchSession: () => session?.touch?.() ?? Promise.resolve(null),
      path,
      onPending: () => {
        loginSucceededRef.current = false;
        setInfo(null);
        setError(
          "No se pudo sincronizar la sesión. Intenta Entrar de nuevo.",
        );
      },
    });
  }

  async function finalizeSignIn() {
    if (!signIn) {
      throw new Error("El servicio de autenticación no está listo.");
    }

    const result = await signIn.finalize({
      navigate: async () => undefined,
    });

    const message = getSignInFlowErrorMessage(
      result,
      errors,
      "No se pudo activar la sesión. Intenta de nuevo.",
    );

    if (result.error) {
      throw new Error(message);
    }

    await goAfterAuth(redirectPath);
  }

  /**
   * Production Clerk uses single_session_mode. If the identifier already has a
   * live session (other tab/device, incomplete logout), password() surfaces
   * "You're already signed in" / existingSession — activate that session and
   * enter the app instead of blocking login.
   */
  async function activateExistingSession(sessionId: string) {
    loginSucceededRef.current = true;
    await setActive({
      session: sessionId,
      navigate: async () => undefined,
    });
    await goAfterAuth(redirectPath);
  }

  function extractExistingSessionId(result?: { error?: unknown } | null): string | null {
    const fromSignIn = signIn?.existingSession?.sessionId;
    if (fromSignIn) return fromSignIn;

    const error = result?.error;
    if (!error || typeof error !== "object") return null;
    const meta =
      "meta" in error ? (error as { meta?: Record<string, unknown> | null }).meta : null;
    const fromMeta = meta && typeof meta.sessionId === "string" ? meta.sessionId : null;
    return fromMeta;
  }

  async function sendVerificationCode(strategy: VerificationStrategy) {
    if (!signIn) {
      throw new Error("El servicio de autenticación no está listo.");
    }

    if (strategy === "email_code") {
      const result = await signIn.mfa.sendEmailCode();
      const message = getSignInFlowErrorMessage(
        result,
        errors,
        "No se pudo enviar el código de verificación.",
      );
      if (result.error) throw new Error(message);
      return;
    }

    if (strategy === "phone_code") {
      const result = await signIn.mfa.sendPhoneCode();
      const message = getSignInFlowErrorMessage(
        result,
        errors,
        "No se pudo enviar el código al teléfono.",
      );
      if (result.error) throw new Error(message);
    }
  }

  async function ensureVerificationCodeSent(
    strategy: VerificationStrategy,
    options?: { force?: boolean },
  ): Promise<boolean> {
    if (!signIn) {
      throw new Error("El servicio de autenticación no está listo.");
    }

    if (
      !options?.force &&
      (isVerificationCodeActive(signIn.secondFactorVerification) ||
        verificationSendStartedRef.current)
    ) {
      return false;
    }

    if (strategy !== "email_code" && strategy !== "phone_code") {
      return false;
    }

    verificationSendStartedRef.current = true;

    try {
      await sendVerificationCode(strategy);
      if (options?.force) {
        startResendCooldown();
      }
      return true;
    } catch (error) {
      verificationSendStartedRef.current = false;
      throw error;
    }
  }

  async function enterVerificationStep() {
    if (!signIn) {
      throw new Error("El servicio de autenticación no está listo.");
    }

    restoredVerificationRef.current = true;

    const strategy = resolveSecondFactorStrategy(signIn);
    const reason = verificationReason(signIn.status);

    if (!strategy) {
      throw new Error(
        "No se pudo iniciar la verificación de seguridad. Intenta de nuevo o contacta soporte.",
      );
    }

    setVerificationStrategy(strategy);
    setVerificationReasonState(reason);
    setStep("verification");

    const sent = await ensureVerificationCodeSent(strategy);
    if (sent) {
      startResendCooldown();
    }

    setInfo(verificationHint(strategy, normalizedEmail, reason));
  }

  async function completeSignInIfReady() {
    if (!signIn) {
      throw new Error("El servicio de autenticación no está listo.");
    }

    const outcome = resolvePasswordSignInOutcome(signIn.status);
    if (outcome.action === "finalize") {
      loginSucceededRef.current = true;
      await finalizeSignIn();
      return;
    }
    if (outcome.action === "verification") {
      // Password accepted — security step, not a credential failure.
      setError(null);
      await enterVerificationStep();
      return;
    }
    throw new Error(outcome.message);
  }

  function handleCredentialsSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authBootstrapComplete || !signIn) return;

    if (!normalizedEmail || !password) {
      setError("Ingresa tu correo y contraseña.");
      return;
    }

    setError(null);
    setInfo(null);
    verificationSendStartedRef.current = false;
    restoredVerificationRef.current = false;

    startTransition(async () => {
      try {
        // Live client session: enter app. Do not signOut first (that caused
        // login → cookie wipe → bounce back to /login). After explicit logout
        // (?signed_out=1) never reuse — force password flow.
        if (isSignedIn && !loginSucceededRef.current && !clearStaleSession) {
          await goAfterAuth(redirectPath);
          return;
        }

        if (clearStaleSession && isSignedIn) {
          expireClientUatCookiesInBrowser();
          await signOut().catch(() => null);
          // Clerk needs a beat after signOut before a fresh SignInFuture attempt.
          await new Promise((r) => window.setTimeout(r, 400));
          await signIn?.reset().catch(() => undefined);
        } else if (!isSignedIn) {
          // Clear orphan cookies that make password() fail even with a valid password.
          expireClientUatCookiesInBrowser();
        }

        async function attemptPasswordSignIn() {
          if (!signIn) {
            throw new Error("El servicio de autenticación no está listo.");
          }

          // Always reset so we don't reuse a half-open attempt with another identifier.
          await signIn.reset().catch(() => undefined);

          return signIn.password({
            emailAddress: normalizedEmail,
            password,
          });
        }

        async function recoverResidualThenRetryPassword() {
          expireClientUatCookiesInBrowser();
          await signOut().catch(() => null);
          await new Promise((r) => window.setTimeout(r, 400));
          await signIn?.reset().catch(() => undefined);
          return attemptPasswordSignIn();
        }

        let result = await attemptPasswordSignIn();

        const existingSessionId = extractExistingSessionId(result);
        if (
          !clearStaleSession &&
          existingSessionId &&
          (result.error || signIn.existingSession)
        ) {
          await activateExistingSession(existingSessionId);
          return;
        }

        if (result.error && isAlreadySignedInAuthError(result)) {
          const retrySessionId = extractExistingSessionId(result);
          if (!clearStaleSession && retrySessionId) {
            await activateExistingSession(retrySessionId);
            return;
          }
          // Prefer entering the app over wiping the live Clerk client — never
          // after explicit logout (?signed_out=1).
          if (!clearStaleSession && isSignedIn) {
            await goAfterAuth(redirectPath);
            return;
          }
          result = await recoverResidualThenRetryPassword();
          const afterRetrySession = extractExistingSessionId(result);
          if (
            !clearStaleSession &&
            afterRetrySession &&
            (result.error || signIn.existingSession)
          ) {
            await activateExistingSession(afterRetrySession);
            return;
          }
        }

        if (result.error) {
          setError(
            getSignInFlowErrorMessage(
              result,
              errors,
              "Correo o contraseña incorrectos. Verifica tus datos e intenta de nuevo.",
            ),
          );
          return;
        }

        await completeSignInIfReady();
      } catch (err) {
        if (isAlreadySignedInAuthError(err)) {
          try {
            if (clearStaleSession) {
              expireClientUatCookiesInBrowser();
              await signOut().catch(() => null);
              await signIn?.reset().catch(() => undefined);
              setError(
                "Había una sesión residual. Intenta Entrar de nuevo con tu correo y contraseña.",
              );
              return;
            }
            const sessionId = extractExistingSessionId();
            if (sessionId) {
              await activateExistingSession(sessionId);
              return;
            }
            if (isSignedIn) {
              await goAfterAuth(redirectPath);
              return;
            }
            if (signIn) {
              expireClientUatCookiesInBrowser();
              await signOut().catch(() => null);
              await new Promise((r) => window.setTimeout(r, 400));
              await signIn.reset().catch(() => undefined);
              const retry = await signIn.password({
                emailAddress: normalizedEmail,
                password,
              });
              const retrySession = extractExistingSessionId(retry);
              if (retrySession) {
                await activateExistingSession(retrySession);
                return;
              }
              if (!retry.error) {
                await completeSignInIfReady();
                return;
              }
              setError(
                getSignInFlowErrorMessage(
                  retry,
                  errors,
                  "Había una sesión residual. Intenta Entrar de nuevo.",
                ),
              );
              return;
            }
          } catch {
            // fall through to generic error
          }
        }

        setError(
          err instanceof Error
            ? err.message
            : "No se pudo iniciar sesión. Intenta de nuevo.",
        );
      }
    });
  }

  async function verifySecondFactor(trimmedCode: string) {
    if (!signIn || !verificationStrategy) {
      throw new Error("El servicio de autenticación no está listo.");
    }

    if (verificationReasonState === "first_factor") {
      return signIn.emailCode.verifyCode({ code: trimmedCode });
    }

    switch (verificationStrategy) {
      case "email_code":
        return signIn.mfa.verifyEmailCode({ code: trimmedCode });
      case "phone_code":
        return signIn.mfa.verifyPhoneCode({ code: trimmedCode });
      case "totp":
        return signIn.mfa.verifyTOTP({ code: trimmedCode });
      case "backup_code":
        return signIn.mfa.verifyBackupCode({ code: trimmedCode });
      default:
        throw new Error("Método de verificación no soportado.");
    }
  }

  function startEmailCodeSignIn() {
    if (!authBootstrapComplete || !signIn) return;
    if (!normalizedEmail) {
      setError("Ingresa tu correo electrónico.");
      return;
    }

    setError(null);
    setInfo(null);
    verificationSendStartedRef.current = false;
    restoredVerificationRef.current = false;

    startTransition(async () => {
      try {
        if (isSignedIn && !loginSucceededRef.current && !clearStaleSession) {
          await goAfterAuth(redirectPath);
          return;
        }
        if (clearStaleSession && isSignedIn) {
          expireClientUatCookiesInBrowser();
          await signOut().catch(() => null);
          await new Promise((r) => window.setTimeout(r, 400));
        }

        await signIn.reset().catch(() => undefined);
        const result = await signIn.emailCode.sendCode({
          emailAddress: normalizedEmail,
        });
        const message = getSignInFlowErrorMessage(
          result,
          errors,
          "No se pudo enviar el código. En Clerk debe estar habilitado Email verification code.",
        );
        if (result.error) {
          setError(message);
          return;
        }

        setVerificationStrategy("email_code");
        setVerificationReasonState("first_factor");
        setStep("verification");
        setCode("");
        setInfo(verificationHint("email_code", normalizedEmail, "first_factor"));
        startResendCooldown();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "No se pudo enviar el código. Intenta de nuevo.",
        );
      }
    });
  }

  function handleVerificationSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!clerkReady || !signIn || !verificationStrategy) return;

    const trimmedCode = code.trim();
    const minLength = verificationStrategy === "backup_code" ? 4 : 6;
    if (trimmedCode.length < minLength) {
      setError(
        verificationStrategy === "backup_code"
          ? "Ingresa tu código de respaldo."
          : "Ingresa el código de 6 dígitos.",
      );
      return;
    }

    setError(null);

    startTransition(async () => {
      try {
        const result = await verifySecondFactor(trimmedCode);
        const message = getSignInFlowErrorMessage(
          result,
          errors,
          "Código inválido o expirado. Intenta de nuevo.",
        );

        if (result.error) {
          setError(message);
          return;
        }

        if (signIn.status !== "complete") {
          if (requiresSecondFactor(signIn.status)) {
            const strategy = resolveSecondFactorStrategy(signIn) ?? "email_code";
            setVerificationStrategy(strategy);
            setVerificationReasonState(verificationReason(signIn.status));
            if (strategy === "email_code" || strategy === "phone_code") {
              await sendVerificationCode(strategy);
            }
            setInfo(
              verificationHint(
                strategy,
                normalizedEmail,
                verificationReason(signIn.status),
              ),
            );
            startResendCooldown();
            return;
          }
          if (signIn.status === "needs_first_factor") {
            setError("Verificación incompleta. Revisa el código e intenta de nuevo.");
            return;
          }
          setError("No se pudo completar el inicio de sesión. Intenta de nuevo.");
          return;
        }

        loginSucceededRef.current = true;
        await finalizeSignIn();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Código inválido o expirado. Intenta de nuevo.",
        );
      }
    });
  }

  function resendVerificationCode() {
    if (!signIn || !verificationStrategy || resendCooldown > 0) return;
    if (verificationStrategy !== "email_code" && verificationStrategy !== "phone_code") {
      return;
    }

    setError(null);
    startTransition(async () => {
      try {
        if (verificationReasonState === "first_factor") {
          const result = await signIn.emailCode.sendCode({
            emailAddress: normalizedEmail,
          });
          const message = getSignInFlowErrorMessage(
            result,
            errors,
            "No se pudo reenviar el código.",
          );
          if (result.error) {
            setError(message);
            return;
          }
        } else {
          await sendVerificationCode(verificationStrategy);
        }
        setInfo(
          verificationHint(
            verificationStrategy,
            normalizedEmail,
            verificationReasonState,
          ),
        );
        startResendCooldown();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "No se pudo reenviar el código.",
        );
      }
    });
  }

  async function startOver() {
    if (!signIn) return;

    setError(null);
    setInfo(null);
    setCode("");
    setStep("credentials");
    setVerificationStrategy(null);
    setVerificationReasonState(null);
    verificationSendStartedRef.current = false;
    restoredVerificationRef.current = false;
    await signIn.reset();
  }

  const showVerificationStep =
    step === "verification" ||
    (!clearStaleSession &&
      signIn != null &&
      requiresSecondFactor(signIn.status));

  if (!authBootstrapComplete) {
    return (
      <div className="flex min-h-[12rem] items-center justify-center text-sm text-muted-foreground">
        Preparando acceso…
      </div>
    );
  }

  if (!signIn) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-destructive">
          No se pudo cargar el inicio de sesión. Verifica tu conexión e intenta de nuevo.
        </p>
        <Button type="button" variant="outline" className="w-full" onClick={() => window.location.reload()}>
          Reintentar
        </Button>
      </div>
    );
  }

  if (showVerificationStep) {
    const strategy =
      verificationStrategy ??
      (signIn ? resolveSecondFactorStrategy(signIn) : null);
    const reason =
      verificationReasonState ??
      (signIn ? verificationReason(signIn.status) : null);
    const resendLabel =
      resendCooldown > 0
        ? `Reenviar código (${formatResendCooldown(resendCooldown)})`
        : "Reenviar código";

    return (
      <form className="space-y-5" onSubmit={handleVerificationSubmit}>
        <div className="space-y-1 text-center">
          <h1 className="font-heading text-xl font-semibold tracking-tight text-foreground">
            {strategy ? verificationTitle(strategy, reason) : "Verifica tu acceso"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {strategy
              ? verificationDescription(strategy, reason)
              : "Por seguridad, confirma tu identidad con el código enviado a tu correo."}
          </p>
        </div>

        {error ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-center text-sm text-destructive">
            {error}
          </div>
        ) : null}

        {info ? (
          <div className="rounded-xl border border-pragma-cyan/30 bg-pragma-soft-cyan/40 px-3 py-2.5 text-center text-sm text-foreground">
            {info}
          </div>
        ) : null}

        <div className="grid gap-1.5">
          <Label htmlFor="sign-in-verification-code">
            {strategy === "backup_code" ? "Código de respaldo" : "Código de verificación"}
          </Label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="sign-in-verification-code"
              inputMode={strategy === "backup_code" ? "text" : "numeric"}
              autoComplete="one-time-code"
              value={code}
              onChange={(event) =>
                setCode(
                  strategy === "backup_code"
                    ? event.target.value.trim()
                    : event.target.value.replace(/\D/g, "").slice(0, 6),
                )
              }
              className="pl-9 tracking-[0.3em]"
              placeholder={strategy === "backup_code" ? "código" : "000000"}
              maxLength={strategy === "backup_code" ? 32 : 6}
              required
            />
          </div>
        </div>

        <Button
          type="submit"
          variant="brand"
          className="h-11 w-full"
          disabled={isFetching || !strategy}
        >
          {isFetching ? "Verificando…" : "Confirmar e ingresar"}
        </Button>

        <div className="flex flex-col gap-2">
          {strategy === "email_code" || strategy === "phone_code" ? (
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              disabled={isFetching || resendCooldown > 0}
              onClick={resendVerificationCode}
            >
              {resendLabel}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            disabled={isFetching}
            onClick={() => void startOver()}
          >
            Volver al inicio de sesión
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form className="space-y-5" onSubmit={handleCredentialsSubmit} autoComplete="off">
      <div className="space-y-1 text-center">
        <h1 className="font-heading text-xl font-semibold tracking-tight text-foreground">
          Iniciar sesión
        </h1>
        <p className="text-sm text-muted-foreground">
          Accede con el correo y la contraseña de tu cuenta.
        </p>
      </div>

      {shouldShowExistingBrowserSessionBanner({
        serverSessionActive,
        isSignedIn: Boolean(isSignedIn),
        clearStaleSession,
      }) ? (
        <div className="space-y-2 rounded-xl border border-pragma-cyan/30 bg-pragma-soft-cyan/40 px-3 py-3 text-center">
          <p className="text-sm text-foreground">
            Ya hay una sesión en este navegador.
          </p>
          <Button
            type="button"
            variant="brand"
            className="h-10 w-full"
            disabled={isFetching}
            onClick={() => void goAfterAuth(redirectPath)}
          >
            Continuar
          </Button>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-center text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {info ? (
        <div className="rounded-xl border border-pragma-cyan/30 bg-pragma-soft-cyan/40 px-3 py-2.5 text-center text-sm text-foreground">
          {info}
        </div>
      ) : null}

      <div className="space-y-4">
        <div className="grid gap-1.5">
          <Label htmlFor="sign-in-email">Correo electrónico</Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="sign-in-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="pl-9"
              placeholder="tu@correo.com"
              required
            />
          </div>
        </div>

        <PasswordInput
          id="sign-in-password"
          label="Contraseña"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          placeholder="••••••••"
        />
        <p className="text-right text-xs">
          <Link
            href={
              normalizedEmail
                ? `/forgot-password?email=${encodeURIComponent(normalizedEmail)}`
                : "/forgot-password"
            }
            className="font-medium text-pragma-electric hover:underline"
          >
            Olvidé mi contraseña
          </Link>
        </p>
      </div>

      <Button type="submit" variant="brand" className="h-11 w-full" disabled={isFetching}>
        {isFetching ? "Ingresando…" : "Iniciar sesión"}
      </Button>

      <Button
        type="button"
        variant="outline"
        className="h-11 w-full"
        disabled={isFetching}
        onClick={() => startEmailCodeSignIn()}
      >
        Entrar con código al correo
      </Button>

      {showSignUpLink ? (
        <p className="text-center text-sm text-muted-foreground">
          ¿No tienes cuenta?{" "}
          <Link href="/sign-up" className="font-medium text-pragma-electric hover:underline">
            Crear cuenta
          </Link>
        </p>
      ) : (
        <p className="text-center text-sm text-muted-foreground">
          El acceso lo crea el administrador desde el panel Owner.
        </p>
      )}
    </form>
  );
}
