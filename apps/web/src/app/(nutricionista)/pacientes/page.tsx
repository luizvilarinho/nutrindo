import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { parseListParams } from "./_components/list-params";
import { PatientList } from "./_components/patient-list";

export const metadata: Metadata = { title: "Pacientes" };

export default function Page({ searchParams }: PageProps<"/pacientes">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {searchParams.then((sp) => {
        const initial = parseListParams(sp);
        // A chave remonta a lista quando a URL traz outros filtros (ex.: links do Início).
        return <PatientList key={Object.values(initial).join("|")} initial={initial} />;
      })}
    </Suspense>
  );
}
