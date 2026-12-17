import type { Metadata } from "next";
import Link from "next/link";
import { TermText } from "@/components/domain/term-text";
import { AuthShell } from "@/components/shell/auth-shell";
import { TERM_TITLES } from "@/lib/terms";

export const metadata: Metadata = { title: "Termos de uso", alternates: { canonical: "/termos" } };

/** Página pública: os termos aceitos no Nutrindo (LGPD e TCLE), da fonte única `lib/terms`. */
export default function Page() {
  return (
    <AuthShell width="wide">
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">Termos de uso</h1>
        <p className="type-body text-text-secondary">Os termos que o paciente aceita ao receber o convite do nutricionista.</p>
      </div>
      <section aria-labelledby="termo-lgpd" className="flex flex-col gap-2">
        <h2 id="termo-lgpd" className="type-h4">
          {TERM_TITLES.lgpd}
        </h2>
        <p className="type-body text-text-secondary">
          Quais dados são tratados, para quê, com quem são compartilhados e os seus direitos.{" "}
          <Link href="/privacidade" className="font-medium text-primary underline underline-offset-4">
            Ler na Política de privacidade
          </Link>
        </p>
      </section>
      <section aria-labelledby="termo-tcle" className="flex flex-col gap-4 border-t border-border pt-6">
        <h2 id="termo-tcle" className="type-h4">
          {TERM_TITLES.tcle}
        </h2>
        <TermText kind="tcle" nutritionist={null} />
      </section>
      <p className="border-t border-border pt-6 type-body text-text-secondary">
        É nutricionista e assina uma faixa paga?{" "}
        <Link href="/termos-do-assinante" className="font-medium text-primary underline underline-offset-4">
          Ler os Termos do assinante
        </Link>
      </p>
    </AuthShell>
  );
}
