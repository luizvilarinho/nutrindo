import { Suspense } from "react";
import { PatientGate } from "@/components/shell/area-gate";
import { DbGate } from "@/components/shell/db-gate";
import { PatientShell } from "@/components/shell/patient-shell";
import { RequireRole } from "@/components/shell/require-role";
import { PatientShellSkeleton } from "@/components/shell/shell-skeleton";

export default function PacienteLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PatientShellSkeleton />}>
      <PatientGate>
        {/* DbGate e RequireRole (sessão do mock) ficam até a área do paciente ler da API (Lote 5). */}
        <DbGate fallback={<PatientShellSkeleton />}>
          <RequireRole role="paciente">
            <PatientShell>{children}</PatientShell>
          </RequireRole>
        </DbGate>
      </PatientGate>
    </Suspense>
  );
}
