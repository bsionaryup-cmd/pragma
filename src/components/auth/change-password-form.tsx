"use client";

import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { useState, useTransition } from "react";
import { PasswordInput } from "@/components/auth/password-input";
import { PasswordRequirements } from "@/components/auth/password-requirements";
import { Button } from "@/components/ui/button";
import { validateNewAccountPassword } from "@/lib/auth/password-rules";

/**
 * Cambio de contraseña con sesión activa (Owner + PMS).
 * Clerk `user.updatePassword` — sin backend propio.
 */
export function ChangePasswordForm() {
  const { user, isLoaded } = useUser();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    startTransition(async () => {
      try {
        if (!user) {
          throw new Error("Sesión no disponible. Vuelve a iniciar sesión.");
        }

        const policyError = validateNewAccountPassword(newPassword);
        if (policyError) throw new Error(policyError);
        if (newPassword !== confirmPassword) {
          throw new Error("Las contraseñas no coinciden.");
        }
        if (!currentPassword) {
          throw new Error("Ingresa tu contraseña actual.");
        }
        if (currentPassword === newPassword) {
          throw new Error("La nueva contraseña debe ser distinta a la actual.");
        }

        await user.updatePassword({
          currentPassword,
          newPassword,
          signOutOfOtherSessions: true,
        });

        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setSuccess(
          "Contraseña actualizada correctamente. Úsala en el próximo inicio de sesión.",
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "No se pudo cambiar la contraseña.";
        setError(
          /incorrect|Incorrect|current password/i.test(message)
            ? "La contraseña actual no es correcta."
            : message,
        );
      }
    });
  }

  if (!isLoaded) {
    return <p className="text-sm text-muted-foreground">Cargando…</p>;
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-sm text-foreground">
          {success}
        </div>
      ) : null}

      <PasswordInput
        id="change-password-current"
        label="Contraseña actual"
        value={currentPassword}
        onChange={setCurrentPassword}
        autoComplete="current-password"
        required
      />
      <div className="space-y-2">
        <PasswordInput
          id="change-password-new"
          label="Nueva contraseña"
          value={newPassword}
          onChange={setNewPassword}
          autoComplete="new-password"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          required
        />
        <PasswordRequirements
          password={newPassword}
          visible={focused || newPassword.length > 0}
        />
      </div>
      <PasswordInput
        id="change-password-confirm"
        label="Confirmar nueva contraseña"
        value={confirmPassword}
        onChange={setConfirmPassword}
        autoComplete="new-password"
        required
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button type="submit" variant="brand" disabled={pending}>
          {pending ? "Guardando…" : "Actualizar contraseña"}
        </Button>
        <p className="text-xs text-muted-foreground">
          ¿No recuerdas la actual?{" "}
          <Link
            href="/forgot-password"
            className="font-medium text-pragma-electric hover:underline"
          >
            Recuperar por correo
          </Link>
        </p>
      </div>
    </form>
  );
}
