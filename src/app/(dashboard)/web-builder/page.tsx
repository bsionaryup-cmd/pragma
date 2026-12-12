import dynamic from "next/dynamic";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ModuleShellFill, ModuleShellFlow } from "@/components/layout/module-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { hasPermission, requirePermission } from "@/lib/auth";
import { loadWebBuilderHubAction } from "@/features/web-builder/actions/web-builder.actions";
import { OWNER_DASHBOARD_PATH } from "@/lib/platform/constants";
import { PILOT_PMS_ORGANIZATION_ID } from "@/lib/platform/constants.client";
import { getCurrentTenantContext } from "@/lib/platform/tenant-context";
import type { AppUserRole } from "@/types/auth";

const WebBuilderHub = dynamic(
  () =>
    import("@/features/web-builder/components/web-builder-hub").then((m) => ({
      default: m.WebBuilderHub,
    })),
  { loading: () => <div className="p-8 text-sm text-muted-foreground">Cargando…</div> },
);

function WebBuilderLoadError({ message }: { message: string }) {
  return (
    <ModuleShellFlow className="bg-background px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl space-y-4">
        <Link
          href="/panel"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Volver al panel
        </Link>
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle>WEB BUILDER no disponible</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p className="text-foreground">{message}</p>
            <p>
              Si acabas de activar el módulo, confirma que la organización está
              activa y que las migraciones de sitios web están aplicadas.
            </p>
            <p>
              Como Owner, también puedes{" "}
              <Link
                href={`/api/owner/enter-tenant/${PILOT_PMS_ORGANIZATION_ID}?next=${encodeURIComponent("/web-builder")}`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                entrar al tenant piloto
              </Link>{" "}
              o elegir otro desde{" "}
              <Link
                href={OWNER_DASHBOARD_PATH}
                className="font-medium text-foreground underline underline-offset-4"
              >
                Owner
              </Link>
              .
            </p>
          </CardContent>
        </Card>
      </div>
    </ModuleShellFlow>
  );
}

export default async function WebBuilderPage() {
  // Owner without an active impersonation has organizationId=null by design.
  // Auto-enter the pilot PMS tenant so Web Builder is usable without a manual
  // round-trip through Owner → Impersonar.
  const ctx = await getCurrentTenantContext();
  if (ctx?.isPlatformOwner && !ctx.organizationId) {
    redirect(
      `/api/owner/enter-tenant/${PILOT_PMS_ORGANIZATION_ID}?next=${encodeURIComponent("/web-builder")}`,
    );
  }

  const auth = await requirePermission("website:read");
  const result = await loadWebBuilderHubAction();

  if (!result.ok) {
    return <WebBuilderLoadError message={result.error} />;
  }

  const canManage = hasPermission(auth.role as AppUserRole, "website:manage");

  return (
    <ModuleShellFill>
      <WebBuilderHub
        initialSite={result.data.site}
        initialMedia={result.data.media}
        canManage={canManage}
      />
    </ModuleShellFill>
  );
}
