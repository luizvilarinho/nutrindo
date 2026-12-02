import type { Metadata } from "next";
import { Suspense } from "react";
import { PlansTab } from "../_components/plans-tab";
import { TabSkeleton } from "../_components/tab-skeleton";

export const metadata: Metadata = { title: "Planos do paciente" };

export default function Page({ params }: PageProps<"/pacientes/[id]/planos">) {
  return (
    <Suspense fallback={<TabSkeleton />}>
      {params.then(({ id }) => (
        <PlansTab patientId={id} />
      ))}
    </Suspense>
  );
}
