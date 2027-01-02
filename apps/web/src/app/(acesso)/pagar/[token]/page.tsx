import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { AuthSkeleton } from "../../_components/auth-skeleton";
import { PayView } from "./_components/pay-view";

// Sem nome, valor nem descrição: a prévia do link aparece no WhatsApp. Sem referrer: o endereço leva o token.
export const metadata: Metadata = {
  title: "Pagamento",
  description: "Página de pagamento por Pix.",
  robots: { index: false },
  referrer: "no-referrer",
};

export default function Page({ params }: PageProps<"/pagar/[token]">) {
  return (
    <AuthShell>
      <Suspense fallback={<AuthSkeleton />}>{params.then(({ token }) => <PayView token={token} />)}</Suspense>
    </AuthShell>
  );
}
