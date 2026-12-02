import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { PatientLayout } from "./_components/patient-layout";

export default function PacienteLayout({ children, params }: LayoutProps<"/pacientes/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ id }) => (
        <PatientLayout patientId={id}>{children}</PatientLayout>
      ))}
    </Suspense>
  );
}
