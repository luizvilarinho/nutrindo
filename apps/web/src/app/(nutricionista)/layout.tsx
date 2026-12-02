import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { NutritionistGate } from "@/components/shell/area-gate";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";

export default function NutricionistaLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <NutritionistGate>
        <AppShell>{children}</AppShell>
      </NutritionistGate>
    </Suspense>
  );
}
