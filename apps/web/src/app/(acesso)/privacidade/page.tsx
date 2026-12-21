import type { Metadata } from "next";
import Link from "next/link";
import { TermText } from "@/components/domain/term-text";
import { AuthShell } from "@/components/shell/auth-shell";
import { SELLER } from "@/lib/legal";

export const metadata: Metadata = { title: "Política de privacidade", alternates: { canonical: "/privacidade" } };

/** Página pública: o termo LGPD que o paciente aceita no convite, sem os dados de um nutricionista, e o que vale só para nutricionistas. */
export default function Page() {
  return (
    <AuthShell width="wide">
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">Política de privacidade</h1>
        <p className="type-body text-text-secondary">
          Como o Nutrindo trata os dados de saúde de quem é acompanhado por um nutricionista. É o mesmo texto do termo de
          consentimento para dados de saúde (LGPD), aceito pelo paciente no convite. O que vale só para nutricionistas
          está no fim.
        </p>
      </div>
      <TermText kind="lgpd" nutritionist={null} headingLevel={2} />
      <section aria-labelledby="nutricionistas" className="flex flex-col gap-2 border-t border-border pt-6">
        <h2 id="nutricionistas" className="type-h4">
          Para nutricionistas
        </h2>
        <p className="type-body text-text">
          As estatísticas de uso do item 4 valem também para a sua conta. Se você chegou por um link de campanha, como um
          anúncio no Instagram, a origem desse link (os parâmetros UTM: fonte, meio, campanha e anúncio) fica guardada no
          seu navegador por 30 dias e é gravada na sua conta quando você a cria. Serve só para sabermos quais campanhas
          trazem cadastros e assinaturas, e nenhum dado de pacientes entra nessa medição. Para consultar ou pedir a
          exclusão desse dado, escreva para {SELLER.email}.
        </p>
      </section>
      <Link href="/termos" className="self-start type-body-sm font-medium text-primary underline underline-offset-4">
        Ver os Termos de uso
      </Link>
    </AuthShell>
  );
}
