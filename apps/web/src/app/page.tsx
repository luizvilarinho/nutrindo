import {
  ChartColumn,
  ChartLine,
  CircleCheck,
  ClipboardList,
  MessageCircle,
  Monitor,
  Repeat,
  Salad,
  ShoppingCart,
  Smartphone,
  Tablet,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Logo, LogoMark } from "@/components/domain/logo";
import { SkipLink } from "@/components/shell/skip-link";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { PLANS, fmtPrice, getPlan } from "@/lib/billing/plans";
import { SELLER } from "@/lib/legal";
import { siteUrl } from "@/lib/site";
import { SignupCta } from "./_components/signup-cta";

const TITLE = "Nutrindo: seu consultório na palma da mão";
const DESCRIPTION =
  "Prescreva dietas, acompanhe seus pacientes e simplifique sua rotina. Direto do navegador, sem baixar nenhum aplicativo.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "Nutrindo", locale: "pt_BR", type: "website" },
};

const CONTAINER = "mx-auto w-full max-w-[1120px] px-4 sm:px-6 lg:px-8";

type Feature = { icon: LucideIcon; title: string; text: string; soon?: boolean };

const NUTRITIONIST_FEATURES: Feature[] = [
  {
    icon: ClipboardList,
    title: "Gestão completa de pacientes",
    text: "Cadastre os seus pacientes, registre tudo o que foi prescrito e acompanhe a evolução de cada um semana a semana.",
  },
  {
    icon: Salad,
    title: "Dietas com contagem automática de calorias",
    text: "Monte planos alimentares com o cálculo de calorias feito na hora, sem conta manual.",
  },
  {
    icon: ChartColumn,
    title: "Tabela TACO integrada",
    text: "Os dados nutricionais da Tabela Brasileira de Composição de Alimentos já estão na plataforma. Precisa de algo que não está na lista? Cadastre os seus próprios alimentos.",
  },
  {
    icon: MessageCircle,
    title: "Envio pelo WhatsApp",
    text: "Mande o convite e o plano ao paciente pelo WhatsApp, com a mensagem já pronta, em um toque.",
  },
  {
    icon: ChartLine,
    title: "Acompanhamento de engajamento",
    text: "Veja quando cada paciente acessou a plataforma e quanto tempo ficou nela, e saiba quem está seguindo o plano e quem precisa de um incentivo.",
    soon: true,
  },
];

const PATIENT_ITEMS: { icon: LucideIcon; text: string; soon?: boolean }[] = [
  { icon: CircleCheck, text: "A sua dieta sempre à mão" },
  { icon: Repeat, text: "Lista de substituições, para variar o cardápio sem sair do plano" },
  { icon: ShoppingCart, text: "Lista de supermercado pronta para cada período", soon: true },
];

const LEGAL_LINKS = [
  { href: "/privacidade", label: "Política de privacidade" },
  { href: "/termos", label: "Termos de uso" },
  { href: "/termos-do-assinante", label: "Termos do assinante" },
];

/**
 * Dados estruturados (schema.org) para a busca: o que é o Nutrindo, para quem e quanto custa. Só dados
 * fixos do código; o "<" vira \u003c para o JSON nunca fechar a tag script.
 */
function structuredData(): string {
  const url = siteUrl().toString();
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", name: "Nutrindo", url, email: SELLER.email, logo: new URL("/icon.svg", url).toString() },
      {
        "@type": "WebApplication",
        name: "Nutrindo",
        url,
        description: DESCRIPTION,
        applicationCategory: "HealthApplication",
        operatingSystem: "Web",
        inLanguage: "pt-BR",
        audience: { "@type": "Audience", audienceType: "Nutricionistas" },
        offers: PLANS.map((plan) => ({
          "@type": "Offer",
          name: `Faixa ${plan.name}, até ${plan.maxPatients} pacientes`,
          price: plan.monthlyPrice.toFixed(2),
          priceCurrency: "BRL",
        })),
      },
    ],
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Landing pública. Quem já entrou nem chega aqui: o proxy leva para a sua área. */
export default function Home() {
  const freePatients = getPlan("inicial").maxPatients;
  const firstPaid = PLANS.find((p) => p.monthlyPrice > 0);
  return (
    <div className="flex min-h-dvh flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData() }} />
      <SkipLink />
      <header className="border-b border-border bg-surface">
        <div className={`${CONTAINER} flex h-16 items-center justify-between gap-4`}>
          <Link href="/" aria-label="Nutrindo, página inicial">
            <Logo />
          </Link>
          <Link href="/entrar" className={buttonClasses("secondary")}>
            Entrar
          </Link>
        </div>
      </header>

      <main id="conteudo" className="flex flex-1 flex-col">
        <section className={`${CONTAINER} grid items-center gap-12 py-12 sm:py-20 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]`}>
          <div className="flex flex-col items-start gap-6">
            <h1 className="type-display">{TITLE}</h1>
            <p className="max-w-[560px] type-body-lg text-text-secondary">{DESCRIPTION}</p>
            <div className="flex flex-col items-start gap-2">
              <SignupCta position="topo" className={buttonClasses("primary", "md", "px-6")}>
                Comece grátis
              </SignupCta>
              <p className="type-body-sm text-text-secondary">Grátis até {freePatients} pacientes, sem cartão.</p>
            </div>
          </div>
          <div aria-hidden="true" className="hidden aspect-square place-items-center rounded-md bg-primary-subtle lg:grid">
            <LogoMark className="size-48" />
          </div>
        </section>

        <section aria-labelledby="acesso" className={CONTAINER}>
          <div className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6 sm:flex-row sm:items-center sm:gap-8 sm:p-8">
            <div aria-hidden="true" className="flex shrink-0 gap-2 text-primary">
              <Smartphone className="size-8" strokeWidth={1.5} />
              <Tablet className="size-8" strokeWidth={1.5} />
              <Monitor className="size-8" strokeWidth={1.5} />
            </div>
            <div className="flex flex-col gap-2">
              <h2 id="acesso" className="type-h3">
                Acesse de onde estiver
              </h2>
              <p className="type-body text-text-secondary">
                O Nutrindo funciona direto no navegador do celular, do tablet ou do computador. Não ocupa espaço no aparelho, não
                precisa de instalação nem de atualização: é só entrar com o seu e-mail e senha.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="nutricionistas" className={`${CONTAINER} flex flex-col gap-8 py-12 sm:py-20`}>
          <div className="flex flex-col gap-2">
            <h2 id="nutricionistas" className="type-overline text-primary">
              Para nutricionistas
            </h2>
            <p className="type-h2">Menos planilha, mais tempo para cuidar de quem importa.</p>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
            {NUTRITIONIST_FEATURES.map(({ icon: Icon, title, text, soon }) => (
              <li key={title} className="flex gap-4 rounded-md border border-border bg-surface p-4 sm:flex-col sm:p-6">
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-sm bg-primary-subtle text-primary">
                  <Icon className="size-6" strokeWidth={1.5} />
                </span>
                <div className="flex flex-col gap-2">
                  <h3 className="type-h4">{title}</h3>
                  {soon && (
                    <Badge tone="highlight" className="self-start">
                      Em breve
                    </Badge>
                  )}
                  <p className="type-body-sm text-text-secondary">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="pacientes" className={CONTAINER}>
          <div className="flex flex-col gap-6 rounded-md border border-peach-200 bg-accent-subtle p-6 sm:p-8">
            <div className="flex flex-col gap-2">
              <h2 id="pacientes" className="type-overline text-peach-700">
                Para pacientes
              </h2>
              <p className="type-body-lg font-medium">Convidado pelo seu nutricionista? É só acessar o site pelo celular, sem baixar nada:</p>
            </div>
            <ul className="flex flex-col gap-4">
              {PATIENT_ITEMS.map(({ icon: Icon, text, soon }) => (
                <li key={text} className="flex items-start gap-4 type-body">
                  <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-peach-700" strokeWidth={1.5} />
                  <span>
                    {text}
                    {soon && (
                      <Badge tone="highlight" className="ml-2 align-middle">
                        Em breve
                      </Badge>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="comece" className={`${CONTAINER} py-12 sm:py-20`}>
          <div className="flex flex-col items-start gap-6 rounded-md border border-green-200 bg-primary-subtle p-6 sm:items-center sm:p-12 sm:text-center">
            <div className="flex flex-col gap-2 sm:items-center">
              <h2 id="comece" className="type-h2">
                Comece grátis
              </h2>
              <p className="max-w-[640px] type-body-lg text-text-secondary">
                Atenda até {freePatients} pacientes sem pagar nada. Quando o consultório crescer, escolha o pacote ideal para o seu
                número de pacientes.
              </p>
              {firstPaid && (
                <p className="type-body text-text-secondary">
                  Depois, a partir de {fmtPrice(firstPaid.monthlyPrice)} por mês para até {firstPaid.maxPatients} pacientes.
                </p>
              )}
            </div>
            <SignupCta position="final" className={buttonClasses("primary", "md", "px-6")}>
              Criar minha conta
            </SignupCta>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className={`${CONTAINER} flex flex-col items-center gap-2 py-8 text-center`}>
          <LogoMark className="size-6" />
          <p className="type-body-sm text-text-secondary">Nutrindo: nutrição que acompanha você e o seu paciente.</p>
          <nav aria-label="Links legais">
            <ul className="flex flex-wrap justify-center gap-x-6">
              {LEGAL_LINKS.map(({ href, label }) => (
                <li key={href}>
                  <Link href={href} className="inline-block py-2 type-body-sm font-medium text-primary underline-offset-4 hover:underline">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <p className="type-body-sm text-text-secondary">
            Dúvidas ou sugestões? Escreva para{" "}
            <a href={`mailto:${SELLER.email}`} className="font-medium text-primary underline underline-offset-4">
              {SELLER.email}
            </a>
            .
          </p>
        </div>
      </footer>
    </div>
  );
}
