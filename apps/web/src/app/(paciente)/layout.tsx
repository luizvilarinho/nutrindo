import { Suspense } from "react";
import { PatientGate } from "@/components/shell/area-gate";
import { PatientShell } from "@/components/shell/patient-shell";
import { PatientShellSkeleton } from "@/components/shell/shell-skeleton";

export default function PacienteLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PatientShellSkeleton />}>
      <PatientGate>
        <PatientShell>{children}</PatientShell>
      </PatientGate>
    </Suspense>
  );
}
