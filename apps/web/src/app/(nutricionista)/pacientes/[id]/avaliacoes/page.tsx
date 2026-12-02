import type { Metadata } from "next";
import { Suspense } from "react";
import { AssessmentsTab } from "../_components/assessments-tab";
import { TabSkeleton } from "../_components/tab-skeleton";

export const metadata: Metadata = { title: "Avaliações" };

export default function Page({ params }: PageProps<"/pacientes/[id]/avaliacoes">) {
  return (
    <Suspense fallback={<TabSkeleton />}>
      {params.then(({ id }) => (
        <AssessmentsTab patientId={id} />
      ))}
    </Suspense>
  );
}
