import type { Metadata } from "next";
import { Suspense } from "react";
import { GoalsTab } from "../_components/goals-tab";
import { TabSkeleton } from "../_components/tab-skeleton";

export const metadata: Metadata = { title: "Metas" };

/** `?editar=1` abre o editor da meta (vindo de "Definir meta primeiro" e "Definir meta com estes dados"). */
export default function Page({ params, searchParams }: PageProps<"/pacientes/[id]/metas">) {
  return (
    <Suspense fallback={<TabSkeleton />}>
      {Promise.all([params, searchParams]).then(([{ id }, { editar }]) => (
        <GoalsTab key={editar === "1" ? "editar" : "ver"} patientId={id} startEditing={editar === "1"} />
      ))}
    </Suspense>
  );
}
