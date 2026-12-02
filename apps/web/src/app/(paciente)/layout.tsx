import { DbGate } from "@/components/shell/db-gate";
import { PatientShell } from "@/components/shell/patient-shell";
import { RequireRole } from "@/components/shell/require-role";
import { PatientShellSkeleton } from "@/components/shell/shell-skeleton";

export default function PacienteLayout({ children }: { children: React.ReactNode }) {
  return (
    <DbGate fallback={<PatientShellSkeleton />}>
      <RequireRole role="paciente">
        <PatientShell>{children}</PatientShell>
      </RequireRole>
    </DbGate>
  );
}
