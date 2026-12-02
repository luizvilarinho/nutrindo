import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { FoodFormPage } from "../../_components/food-form";

export const metadata: Metadata = { title: "Editar alimento" };

export default function Page({ params }: PageProps<"/alimentos/[foodId]/editar">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ foodId }) => (
        <FoodFormPage foodId={foodId} />
      ))}
    </Suspense>
  );
}
