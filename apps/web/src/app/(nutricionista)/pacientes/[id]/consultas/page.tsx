import type { Metadata } from "next";
import { Suspense } from "react";
import { CareTab } from "../_components/care-tab";
import { TabSkeleton } from "../_components/tab-skeleton";

export const metadata: Metadata = { title: "Consultas" };

export default function Page({ params }: PageProps<"/pacientes/[id]/consultas">) {
  return (
    <Suspense fallback={<TabSkeleton />}>
      {params.then(({ id }) => (
        <CareTab patientId={id} />
      ))}
    </Suspense>
  );
}
