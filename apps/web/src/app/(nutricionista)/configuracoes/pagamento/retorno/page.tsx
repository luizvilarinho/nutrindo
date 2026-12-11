import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { CheckoutReturn } from "./_components/checkout-return";

export const metadata: Metadata = { title: "Pagamento" };

/** Volta do checkout do Mercado Pago. Não lê parâmetros da URL: o estado vem do servidor. */
export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CheckoutReturn />
    </Suspense>
  );
}
