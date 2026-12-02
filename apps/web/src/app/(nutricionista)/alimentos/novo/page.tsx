import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { FoodFormPage } from "../_components/food-form";

export const metadata: Metadata = { title: "Novo alimento" };

export default function Page({ searchParams }: PageProps<"/alimentos/novo">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {searchParams.then(({ nome }) => (
        <FoodFormPage initialName={typeof nome === "string" ? nome.slice(0, 120) : ""} />
      ))}
    </Suspense>
  );
}
