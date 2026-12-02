import type { Metadata } from "next";
import { Suspense } from "react";
import { AdherenceTab } from "../_components/adherence-tab";
import { TabSkeleton } from "../_components/tab-skeleton";

export const metadata: Metadata = { title: "Adesão" };

export default function Page({ params }: PageProps<"/pacientes/[id]/adesao">) {
  return (
    <Suspense fallback={<TabSkeleton />}>
      {params.then(({ id }) => (
        <AdherenceTab patientId={id} />
      ))}
    </Suspense>
  );
}
