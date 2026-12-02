import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { FoodDetail } from "../_components/food-detail";

export const metadata: Metadata = { title: "Alimento" };

export default function Page({ params }: PageProps<"/alimentos/[foodId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ foodId }) => (
        <FoodDetail foodId={foodId} />
      ))}
    </Suspense>
  );
}
