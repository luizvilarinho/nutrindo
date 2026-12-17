import type { Metadata } from "next";
import Link from "next/link";
import { TermText } from "@/components/domain/term-text";
import { AuthShell } from "@/components/shell/auth-shell";

export const metadata: Metadata = { title: "Política de privacidade", alternates: { canonical: "/privacidade" } };

/** Página pública: o termo LGPD que o paciente aceita no convite, sem os dados de um nutricionista. */
export default function Page() {
  return (
    <AuthShell width="wide">
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">Política de privacidade</h1>
        <p className="type-body text-text-secondary">
          Como o Nutrindo trata os dados de saúde de quem é acompanhado por um nutricionista. É o mesmo texto do termo de
          consentimento para dados de saúde (LGPD), aceito pelo paciente no convite.
        </p>
      </div>
      <TermText kind="lgpd" nutritionist={null} headingLevel={2} />
      <Link href="/termos" className="self-start type-body-sm font-medium text-primary underline underline-offset-4">
        Ver os Termos de uso
      </Link>
    </AuthShell>
  );
}
