import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { TemplateDetail } from "../_components/template-detail";

export const metadata: Metadata = { title: "Modelo" };

export default function Page({ params }: PageProps<"/modelos/[templateId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ templateId }) => (
        <TemplateDetail templateId={templateId} />
      ))}
    </Suspense>
  );
}
