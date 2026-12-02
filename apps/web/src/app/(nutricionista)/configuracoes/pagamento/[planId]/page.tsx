import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { Checkout } from "./_components/checkout";

export const metadata: Metadata = { title: "Pagamento" };

export default function Page({ params }: PageProps<"/configuracoes/pagamento/[planId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      {params.then(({ planId }) => (
        <Checkout planId={planId} />
      ))}
    </Suspense>
  );
}
