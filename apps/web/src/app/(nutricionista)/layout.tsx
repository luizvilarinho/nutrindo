import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { NutritionistGate } from "@/components/shell/area-gate";
import { DbGate } from "@/components/shell/db-gate";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";

export default function NutricionistaLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <NutritionistGate>
        {/* DbGate fica até as telas deixarem o mock (Lote 5). */}
        <DbGate fallback={<ShellSkeleton />}>
          <AppShell>{children}</AppShell>
        </DbGate>
      </NutritionistGate>
    </Suspense>
  );
}
