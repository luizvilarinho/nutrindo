import type { Metadata } from "next";
import { Suspense } from "react";
import { AnamnesisTab } from "../_components/anamnesis-tab";
import { TabSkeleton } from "../_components/tab-skeleton";

export const metadata: Metadata = { title: "Anamnese" };

export default function Page({ params }: PageProps<"/pacientes/[id]/anamnese">) {
  return (
    <Suspense fallback={<TabSkeleton />}>
      {params.then(({ id }) => (
        <AnamnesisTab patientId={id} />
      ))}
    </Suspense>
  );
}
