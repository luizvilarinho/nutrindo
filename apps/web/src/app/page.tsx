import {
  Apple,
  Check,
  ChevronDown,
  Copy,
  FileText,
  HeartPulse,
  Repeat,
  Upload,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo, LogoMark } from "@/components/domain/logo";
import { SkipLink } from "@/components/shell/skip-link";
import { buttonClasses } from "@/components/ui/button";
import { CONTACT_TIER, PLANS, contactHref, fmtPrice, getPlan } from "@/lib/billing/plans";
import { cn } from "@/lib/cn";
import { SELLER } from "@/lib/legal";
import { siteUrl } from "@/lib/site";
import { PhoneScreen, ResponsiveScreen, Screen } from "./_components/screens";
import { SignupCta } from "./_components/signup-cta";
import atencaoCelular from "./_components/telas/atencao-celular.webp";
import atencao from "./_components/telas/atencao.webp";
import envio from "./_components/telas/envio.webp";
import nutricionista from "./_components/telas/nutricionista.webp";
import pacienteHoje from "./_components/telas/paciente-hoje.webp";
import pacientePlano from "./_components/telas/paciente-plano.webp";
import refeicaoCelular from "./_components/telas/refeicao-celular.webp";
import refeicao from "./_components/telas/refeicao.webp";
import totais from "./_components/telas/totais.webp";

const TITLE = "Nutrindo: seu consultório na palma da mão";
const DESCRIPTION =
  "Organize seus pacientes, monte dietas com o cálculo pronto e envie direto ao celular de quem você atende. O paciente não paga nada.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "Nutrindo", locale: "pt_BR", type: "website" },
};

const CONTAINER = "mx-auto w-full max-w-[1120px] px-4 sm:px-6 lg:px-8";

const HIGHLIGHTS = [
  "O paciente não paga nada",
  "Tabela TACO integrada",
  "Dados em servidores no Brasil",
  "Cancele quando quiser",
];

const STEPS = [
  { title: "Cadastre o paciente", text: "Um por um ou todos de uma vez, importando uma planilha em CSV." },
  { title: "Monte a dieta", text: "Escolha os alimentos e veja calorias e macros somando na hora." },
  { title: "Envie pelo WhatsApp", text: "A mensagem já vai pronta. O paciente aceita o convite e abre o plano no celular." },
];

const EXTRAS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Copy, title: "Salve e reuse seus planos", text: "Guarde um plano ou uma refeição como modelo e comece o próximo sem partir do zero." },
  { icon: FileText, title: "PDF com seu nome e CRN", text: "Para quem prefere o plano impresso ou em arquivo." },
  { icon: Repeat, title: "Substituições", text: "Indique as trocas de cada alimento e o paciente varia sem sair do plano." },
  { icon: HeartPulse, title: "Anamnese, avaliações e metas", text: "O histórico do paciente no mesmo lugar em que você monta a dieta." },
  { icon: Apple, title: "Seus próprios alimentos", text: "Faltou algo na TACO? Cadastre com as suas medidas caseiras." },
  { icon: Upload, title: "Seus dados são seus", text: "Traga os pacientes de uma planilha em CSV e exporte tudo quando quiser." },
];

const FAQ: { question: string; answer: string }[] = [
  {
    question: "O paciente paga ou precisa baixar alguma coisa?",
    answer:
      "Não. Ele recebe o seu convite, cria uma conta gratuita e abre o plano no navegador do celular. O acesso dele já está incluído na sua conta, em qualquer faixa.",
  },
  {
    question: "Preciso de cartão para começar?",
    answer: `Não. A faixa ${getPlan("inicial").name} é gratuita, com até ${getPlan("inicial").maxPatients} pacientes ativos e todos os recursos. Você só informa um cartão se quiser passar para uma faixa maior.`,
  },
  {
    question: "De onde vêm os dados dos alimentos?",
    answer:
      "Da TACO, a Tabela Brasileira de Composição de Alimentos (4ª edição). Você também pode cadastrar os seus próprios alimentos.",
  },
  {
    question: "Funciona no celular e no computador?",
    answer: "Sim, direto no navegador, sem instalar nada. Monte os planos no computador e consulte seus pacientes pelo celular.",
  },
  {
    question: "Posso cancelar quando quiser?",
    answer:
      "Sim, você mesmo cancela em Configurações, sem multa e sem prazo mínimo. Nada é apagado, e você pode exportar seus dados antes e depois.",
  },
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

/** Bloco de recurso: texto de um lado e tela do app do outro (no celular, o texto vem primeiro). */
function FeatureRow({
  id,
  overline,
  title,
  text,
  points,
  reverse = false,
  children,
}: {
  id: string;
  overline: string;
  title: string;
  text: string;
  points: string[];
  reverse?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn(CONTAINER, "grid items-center gap-8 lg:grid-cols-2 lg:gap-16")}>
      <div className={cn("flex min-w-0 flex-col gap-4", reverse && "lg:order-last")}>
        <p className="type-overline text-primary">{overline}</p>
        <h2 id={id} className="type-h2">
          {title}
        </h2>
        <p className="type-body text-text-secondary">{text}</p>
        <ul className="flex flex-col gap-2">
          {points.map((point) => (
            <CheckItem key={point}>{point}</CheckItem>
          ))}
        </ul>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function CheckItem({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2 type-body">
      <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
      <span>{children}</span>
    </li>
  );
}

/** Landing pública, para nutricionistas. Quem já entrou nem chega aqui: o proxy leva para a sua área. */
export default function Home() {
  const freePatients = getPlan("inicial").maxPatients;
  return (
    <div className="flex min-h-dvh flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData() }} />
      <SkipLink />
      <header className="border-b border-border bg-surface">
        <div className={`${CONTAINER} flex h-16 items-center justify-between gap-4`}>
          <Link href="/" aria-label="Nutrindo, página inicial">
            <Logo />
          </Link>
          <nav aria-label="Principal" className="flex items-center gap-2 sm:gap-6">
            <a href="#planos" className="hidden type-button text-text-secondary hover:text-text sm:inline">
              Planos e preços
            </a>
            <a href="#duvidas" className="hidden type-button text-text-secondary hover:text-text sm:inline">
              Dúvidas
            </a>
            <Link href="/entrar" className={buttonClasses("secondary")}>
              Entrar
            </Link>
          </nav>
        </div>
      </header>

      <main id="conteudo" className="flex flex-1 flex-col gap-16 pb-16 sm:gap-24 sm:pb-24">
        <section className="border-b border-border bg-primary-subtle">
          <div className={cn(CONTAINER, "grid items-center gap-10 py-10 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-12")}>
            <div className="flex min-w-0 flex-col items-start gap-6">
              <p className="type-overline text-primary">Para nutricionistas</p>
              <h1 className="type-display">Monte a dieta e envie direto ao celular do paciente</h1>
              <p className="max-w-[560px] type-body-lg text-text-secondary">
                O Nutrindo organiza seus pacientes, faz as contas da dieta e entrega o plano a quem você atende. Sem custo extra: o
                paciente não paga nada.
              </p>
              <div className="flex w-full flex-col items-start gap-2">
                <SignupCta position="topo" className={buttonClasses("primary", "md", "w-full px-6 sm:w-auto")}>
                  Comece grátis
                </SignupCta>
                <p className="type-body-sm text-text-secondary">Grátis até {freePatients} pacientes, sem cartão.</p>
              </div>
            </div>
            <div className="flex min-w-0 items-center justify-center">
              <ResponsiveScreen
                phoneSrc={refeicaoCelular}
                src={refeicao}
                highPriority
                sizes="(width < 64rem) 70vw, 460px"
                alt="Café da manhã sendo montado no Nutrindo: cada alimento com a quantidade e as calorias, e o total da refeição somado"
                className="min-w-0 sm:flex-1"
              />
              <PhoneScreen
                src={pacienteHoje}
                sizes="(width < 40rem) 1px, 168px"
                alt="O mesmo plano no celular da paciente, com as refeições do dia"
                className="relative hidden w-[168px] shrink-0 sm:-ml-4 sm:block"
              />
            </div>
          </div>
          <ul className={cn(CONTAINER, "grid grid-cols-2 gap-x-4 gap-y-2 pb-8 lg:grid-cols-4")}>
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-2 type-body-sm font-medium text-green-800">
                <Check aria-hidden="true" className="mt-1 size-4 shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="como-funciona" className={cn(CONTAINER, "flex flex-col gap-8")}>
          <h2 id="como-funciona" className="type-h2 sm:text-center">
            Do cadastro ao celular do paciente em 3 passos
          </h2>
          <ol className="grid gap-4 sm:grid-cols-3 lg:gap-6">
            {STEPS.map(({ title, text }, i) => (
              <li key={title} className="flex gap-4 rounded-md border border-border bg-surface p-4 sm:flex-col sm:p-6">
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-primary type-button text-neutral-0">
                  {i + 1}
                </span>
                <div className="flex flex-col gap-1">
                  <h3 className="type-h4">{title}</h3>
                  <p className="type-body-sm text-text-secondary">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <FeatureRow
          id="montagem"
          overline="Montagem da dieta"
          title="As contas ficam com o Nutrindo"
          text="Escolha o alimento, ajuste a quantidade e pronto: calorias e macros somam na hora, lado a lado com a meta do paciente."
          points={[
            "Alimentos da TACO, em gramas ou na medida caseira que você cadastrar",
            "Total do dia e de cada refeição sempre à vista",
            "Aviso quando algum valor foge da meta",
          ]}
        >
          <div className="rounded-md bg-surface-muted p-6 sm:p-10">
            <Screen
              src={totais}
              sizes="320px"
              alt="Totais do dia: energia, proteína, carboidrato e gordura, cada um comparado com a meta"
              className="mx-auto max-w-[320px]"
            />
          </div>
        </FeatureRow>

        <FeatureRow
          id="envio"
          overline="Entrega ao paciente"
          title="Publicou, é só mandar no WhatsApp"
          text="Chega de arquivo perdido na conversa. O paciente abre sempre a versão atual do plano, e você sabe quando ele abriu."
          points={[
            "Mensagem pronta, com o link do convite ou do plano",
            "Sem custo extra para você e gratuito para o paciente",
            "Mudou a dieta? Publique de novo e ele já vê a nova",
          ]}
          reverse
        >
          <div className="rounded-md bg-accent-subtle p-4 sm:p-10">
            <Screen
              src={envio}
              sizes="(width < 64rem) 90vw, 480px"
              alt="Janela de plano publicado, com os botões Enviar pelo WhatsApp, Copiar link e Abrir PDF"
              className="mx-auto max-w-[480px]"
            />
          </div>
        </FeatureRow>

        <FeatureRow
          id="acompanhamento"
          overline="Acompanhamento"
          title="Saiba quem precisa de você antes da próxima consulta"
          text="O paciente marca com um toque se seguiu cada refeição. Você vê quem está indo bem e quem sumiu, e chama na hora."
          points={[
            "Lista de quem está há dias sem registrar",
            "Adesão de cada paciente em 7 e 30 dias",
            "Botão para chamar no WhatsApp direto da lista",
          ]}
        >
          <div className="rounded-md bg-surface-muted p-4 sm:p-8">
            <ResponsiveScreen
              phoneSrc={atencaoCelular}
              src={atencao}
              sizes="(width < 64rem) 90vw, 500px"
              alt="Lista de quem precisa de atenção, com pacientes sem registro há alguns dias e um botão de mensagem ao lado de cada um"
            />
          </div>
        </FeatureRow>

        <div className={cn(CONTAINER, "flex flex-col gap-2 sm:items-center")}>
          <SignupCta position="recursos" className={buttonClasses("primary", "md", "w-full px-6 sm:w-auto")}>
            Testar com meus pacientes
          </SignupCta>
          <p className="type-body-sm text-text-secondary">Grátis até {freePatients} pacientes, sem cartão.</p>
        </div>

        <section aria-labelledby="extras" className={cn(CONTAINER, "flex flex-col gap-8")}>
          <h2 id="extras" className="type-h2 sm:text-center">
            E mais para o seu dia a dia
          </h2>
          <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {EXTRAS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-sm bg-primary-subtle text-primary">
                  <Icon className="size-6" strokeWidth={1.5} />
                </span>
                <div className="flex flex-col gap-1">
                  <h3 className="type-body font-semibold text-heading">{title}</h3>
                  <p className="type-body-sm text-text-secondary">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="paciente" className="border-y border-peach-200 bg-accent-subtle">
          <div className={cn(CONTAINER, "grid items-center gap-8 py-12 sm:py-16 lg:grid-cols-2 lg:gap-16")}>
            <div className="flex flex-col gap-4">
              <p className="type-overline text-peach-700">O que o seu paciente vê</p>
              <h2 id="paciente" className="type-h2">
                Um plano fácil de seguir, sempre à mão
              </h2>
              <p className="type-body text-text-secondary">
                Nada de tabela confusa. As refeições aparecem na ordem do dia, em gramas ou medidas caseiras, com as trocas que você permitiu.
              </p>
              <ul className="flex flex-col gap-2">
                <CheckItem>Abre no navegador do celular, sem baixar aplicativo</CheckItem>
                <CheckItem>Registro de cada refeição com um toque</CheckItem>
                <CheckItem>Você escolhe se ele vê calorias e macros</CheckItem>
              </ul>
            </div>
            <div className="flex justify-center gap-4 sm:gap-6">
              <PhoneScreen
                src={pacienteHoje}
                sizes="240px"
                alt="Tela Hoje da paciente, com o café da manhã já marcado como seguido"
                className="w-full max-w-[240px]"
              />
              <PhoneScreen
                src={pacientePlano}
                sizes="240px"
                alt="Plano completo da paciente, com refeições em medidas caseiras e uma opção de troca"
                className="hidden w-full max-w-[240px] sm:mt-10 sm:block"
              />
            </div>
          </div>
        </section>

        <section aria-labelledby="para-quem" className={cn(CONTAINER, "grid items-center gap-8 lg:grid-cols-2 lg:gap-16")}>
          <Image
            src={nutricionista}
            alt=""
            sizes="(width < 64rem) 100vw, 528px"
            className="aspect-[4/3] w-full rounded-md object-cover object-[50%_30%]"
          />
          <div className="flex flex-col gap-4">
            <p className="type-overline text-primary">Para quem é</p>
            <h2 id="para-quem" className="type-h2">
              Feito para quem atende por conta própria
            </h2>
            <p className="type-body text-text-secondary">
              Está conquistando os primeiros pacientes ou já tem a agenda cheia? Troque o Word, a planilha e o PDF solto no WhatsApp por
              um lugar só, e entregue um trabalho com cara de consultório desde o primeiro atendimento.
            </p>
            <p className="type-body text-text-secondary">Comece sem pagar nada. Você só muda de faixa quando a sua carteira crescer.</p>
          </div>
        </section>

        <section aria-labelledby="planos" className={cn(CONTAINER, "flex flex-col gap-8")}>
          <div className="flex flex-col gap-2 sm:items-center sm:text-center">
            <h2 id="planos" className="scroll-mt-8 type-h2">
              Planos e preços
            </h2>
            <p className="type-body text-text-secondary">Todos com os mesmos recursos. O que muda é o número de pacientes.</p>
          </div>
          <ul className="grid gap-4 lg:grid-cols-3 lg:gap-6">
            {PLANS.map((plan) => {
              const free = plan.monthlyPrice === 0;
              return (
                <li
                  key={plan.id}
                  className={cn("flex flex-col gap-4 rounded-md border bg-surface p-6", free ? "border-primary shadow-md" : "border-border")}
                >
                  <div className="flex flex-col gap-1">
                    <h3 className="type-h4">{plan.name}</h3>
                    <p className="type-body-sm text-text-secondary">Até {plan.maxPatients} pacientes ativos</p>
                  </div>
                  <p className="flex items-baseline gap-2">
                    <span className="type-stat">{free ? "Grátis" : fmtPrice(plan.monthlyPrice)}</span>
                    {!free && <span className="type-body-sm text-text-secondary">por mês</span>}
                  </p>
                  <ul className="flex flex-1 flex-col gap-2">
                    <CheckItem>Todos os recursos do Nutrindo</CheckItem>
                    <CheckItem>Acesso gratuito para os pacientes</CheckItem>
                    <CheckItem>{free ? "Sem cartão e sem prazo para acabar" : "Sem multa e sem prazo mínimo"}</CheckItem>
                  </ul>
                  <SignupCta position="planos" className={buttonClasses(free ? "primary" : "secondary", "md", "w-full")}>
                    {free ? "Criar conta grátis" : "Começar pela faixa grátis"}
                  </SignupCta>
                </li>
              );
            })}
          </ul>
          <p className="type-body-sm text-text-secondary sm:text-center">
            Mais de {PLANS[PLANS.length - 1]!.maxPatients} pacientes?{" "}
            <a href={contactHref()} className="font-medium text-primary underline underline-offset-4">
              Escreva para {CONTACT_TIER.email}
            </a>
            .
          </p>
        </section>

        <section aria-labelledby="duvidas" className="mx-auto flex w-full max-w-[768px] flex-col gap-6 px-4 sm:px-6">
          <h2 id="duvidas" className="scroll-mt-8 type-h2 sm:text-center">
            Dúvidas frequentes
          </h2>
          <div className="rounded-md border border-border bg-surface">
            {FAQ.map(({ question, answer }) => (
              <details key={question} className="group border-b border-border last:border-b-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-4 type-body font-medium sm:px-6 [&::-webkit-details-marker]:hidden">
                  {question}
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 shrink-0 text-text-secondary transition-transform duration-150 group-open:rotate-180"
                  />
                </summary>
                <p className="px-4 pb-4 type-body text-text-secondary sm:px-6">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section aria-labelledby="comece" className={CONTAINER}>
          <div className="flex flex-col items-start gap-6 rounded-md border border-green-200 bg-primary-subtle p-6 sm:items-center sm:p-12 sm:text-center">
            <div className="flex flex-col gap-2 sm:items-center">
              <h2 id="comece" className="type-h2">
                Envie a primeira dieta pelo Nutrindo
              </h2>
              <p className="max-w-[640px] type-body-lg text-text-secondary">
                Crie sua conta, cadastre um paciente e veja o plano chegar ao celular dele. Grátis até {freePatients} pacientes.
              </p>
            </div>
            <SignupCta position="final" className={buttonClasses("primary", "md", "w-full px-6 sm:w-auto")}>
              Criar minha conta grátis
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
