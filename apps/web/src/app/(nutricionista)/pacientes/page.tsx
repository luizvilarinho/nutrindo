import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { parseListParams } from "./_components/list-params";
import { PatientListVisit } from "./_components/patient-list-visit";

export const metadata: Metadata = { title: "Pacientes" };

export default function Page({ searchParams }: PageProps<"/pacientes">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {searchParams.then((sp) => (
        <PatientListVisit initial={parseListParams(sp)} />
      ))}
    </Suspense>
  );
}
