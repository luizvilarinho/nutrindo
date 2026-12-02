import { AppShell } from "@/components/shell/app-shell";
import { DbGate } from "@/components/shell/db-gate";
import { RequireRole } from "@/components/shell/require-role";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";

export default function NutricionistaLayout({ children }: { children: React.ReactNode }) {
  return (
    <DbGate fallback={<ShellSkeleton />}>
      <RequireRole role="nutricionista">
        <AppShell>{children}</AppShell>
      </RequireRole>
    </DbGate>
  );
}
