import type { Metadata } from "next";
import Link from "next/link";
import { TermBody } from "@/components/domain/term-text";
import { AuthShell } from "@/components/shell/auth-shell";
import { SUBSCRIBER_TERMS_VERSION_LABEL, subscriberTermSections } from "@/lib/subscriber-terms";

export const metadata: Metadata = { title: "Termos do assinante", alternates: { canonical: "/termos-do-assinante" } };

/** Página pública: o contrato da assinatura do nutricionista, da fonte única `lib/subscriber-terms`. */
export default function Page() {
  return (
    <AuthShell width="wide">
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">Termos do assinante</h1>
        <p className="type-body text-text-secondary">
          As condições da assinatura do Nutrindo para nutricionistas: preços, pagamento, mudança de faixa, cancelamento e devolução.
        </p>
      </div>
      <TermBody sections={subscriberTermSections()} version={SUBSCRIBER_TERMS_VERSION_LABEL} headingLevel={2} />
      <Link href="/privacidade" className="self-start type-body-sm font-medium text-primary underline underline-offset-4">
        Ver a Política de privacidade
      </Link>
    </AuthShell>
  );
}
