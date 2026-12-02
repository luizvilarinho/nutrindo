import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { PlanBuilder } from "./_components/plan-builder";

export const metadata: Metadata = { title: "Construtor de plano" };

export default function Page({ params }: PageProps<"/planos/[planId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ planId }) => (
        <PlanBuilder planId={planId} />
      ))}
    </Suspense>
  );
}
