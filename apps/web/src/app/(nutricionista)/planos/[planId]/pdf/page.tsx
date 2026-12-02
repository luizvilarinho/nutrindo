import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { PlanPdf } from "./_components/plan-pdf";

export const metadata: Metadata = { title: "PDF do plano" };

export default function Page({ params }: PageProps<"/planos/[planId]/pdf">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ planId }) => (
        <PlanPdf planId={planId} />
      ))}
    </Suspense>
  );
}
