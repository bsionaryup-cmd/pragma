import { Suspense } from "react";
import { EmailPasswordForgotPasswordForm } from "@/components/auth/email-password-forgot-password-form";
import { PragmaAuthLayout } from "@/components/auth/pragma-auth-layout";

/**
 * Password recovery for Owner + PMS tenants (unified login).
 * Allowed even with an active session so users can reset from settings.
 */
export default async function ForgotPasswordPage() {
  return (
    <PragmaAuthLayout backHref="/login" backLabel="Iniciar sesión">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <EmailPasswordForgotPasswordForm />
      </Suspense>
    </PragmaAuthLayout>
  );
}
