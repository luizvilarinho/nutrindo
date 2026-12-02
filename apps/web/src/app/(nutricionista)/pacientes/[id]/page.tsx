import type { Metadata } from "next";
import { Suspense } from "react";
import { SummaryTab } from "./_components/summary-tab";
import { TabSkeleton } from "./_components/tab-skeleton";

export const metadata: Metadata = { title: "Resumo do paciente" };

export default function Page({ params }: PageProps<"/pacientes/[id]">) {
  return (
    <Suspense fallback={<TabSkeleton />}>
      {params.then(({ id }) => (
        <SummaryTab patientId={id} />
      ))}
    </Suspense>
  );
}
