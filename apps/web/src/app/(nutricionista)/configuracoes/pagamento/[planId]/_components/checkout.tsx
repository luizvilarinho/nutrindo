"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { NotFoundState } from "@/components/domain/not-found-state";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, RadioGroup, Select } from "@/components/ui/input";
import { PAYMENT_METHOD_LABEL, PLAN_SECTION_HREF, findPlan, fmtPrice, getPlan, type PaymentMethod } from "@/lib/billing/plans";
import { useSubscription, useSubscriptionActions } from "@/lib/billing/subscription";
import { fmtDayMonth, fmtNumber } from "@/lib/format";

type Outcome = "aprovado" | "recusado" | "pix-expirado";

const METHODS: { value: PaymentMethod; description: string }[] = [
  {
    value: "cartao",
    description:
      "Cobrança automática todo mês. Você informa o cartão no ambiente seguro do provedor de pagamento: o Nutrindo não vê nem guarda o número.",
  },
  {
    value: "pix_automatico",
    description: "Você autoriza uma vez no aplicativo do seu banco e o débito acontece todo mês. O banco avisa antes de cada cobrança.",
  },
  { value: "boleto", description: "Um boleto por mês, enviado por e-mail. O pagamento leva até 3 dias úteis para ser confirmado." },
];

/** Resultados que cada forma de pagamento pode simular. */
const OUTCOMES: Record<PaymentMethod, { value: Outcome; label: string }[]> = {
  cartao: [
    { value: "aprovado", label: "Pagamento aprovado" },
    { value: "recusado", label: "Pagamento recusado" },
  ],
  pix_automatico: [
    { value: "aprovado", label: "Pagamento aprovado" },
    { value: "pix-expirado", label: "Pix expirado" },
  ],
  boleto: [{ value: "aprovado", label: "Pagamento aprovado" }],
};

function nextMonthLabel(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return fmtDayMonth(d);
}

/** Tela de pagamento da assinatura. Só layout: nenhuma cobrança é feita e nenhum dado de pagamento é pedido. */
export function Checkout({ planId }: { planId: string }) {
  const subscription = useSubscription();
  const { activatePlan } = useSubscriptionActions();
  const plan = findPlan(planId);
  const [method, setMethod] = useState<PaymentMethod>("cartao");
  const [outcome, setOutcome] = useState<Outcome>("aprovado");
  const [failure, setFailure] = useState<Exclude<Outcome, "aprovado"> | null>(null);
  const [done, setDone] = useState(false);

  if (!plan || plan.monthlyPrice === 0) {
    return (
      <PageContainer>
        <NotFoundState title="Faixa não encontrada" backHref={PLAN_SECTION_HREF} backLabel="Voltar para Meu plano" />
      </PageContainer>
    );
  }

  const breadcrumb = [{ label: "Configurações", href: PLAN_SECTION_HREF }, { label: "Pagamento" }];
  const limit = `até ${fmtNumber(plan.maxPatients)} pacientes`;

  if (done) {
    return (
      <PageContainer>
        <PageHeader breadcrumb={breadcrumb} title="Pagamento" />
        <Card className="w-full max-w-[880px] items-center py-12 text-center sm:py-12">
          <CircleCheck aria-hidden="true" className="size-12 text-success" strokeWidth={1.5} />
          <div className="flex max-w-[440px] flex-col gap-2">
            <h2 className="font-serif text-2xl font-medium tracking-tight text-text">Você está na faixa {plan.name}</h2>
            <p className="type-body text-text-secondary">
              Agora você pode ter {limit}. Esta foi uma simulação: nenhuma cobrança foi feita.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href={PLAN_SECTION_HREF} className={buttonClasses("primary")}>
              Voltar para Meu plano
            </Link>
            <Link href="/pacientes" className={buttonClasses("secondary")}>
              Ver pacientes
            </Link>
          </div>
        </Card>
      </PageContainer>
    );
  }

  const current = getPlan(subscription.planId);
  const regularizing = plan.id === current.id && subscription.overdueSince !== null;
  if (plan.maxPatients <= current.maxPatients && !regularizing) {
    return (
      <PageContainer>
        <NotFoundState
          title={plan.id === current.id ? `Você já está na faixa ${plan.name}` : "Esta mudança não passa pelo pagamento"}
          description="Para mudar para uma faixa menor ou cancelar, use a seção Meu plano."
          backHref={PLAN_SECTION_HREF}
          backLabel="Voltar para Meu plano"
        />
      </PageContainer>
    );
  }

  function pickMethod(next: PaymentMethod) {
    setMethod(next);
    setOutcome("aprovado");
    setFailure(null);
  }

  function pay() {
    if (!plan) return;
    if (outcome !== "aprovado") {
      setFailure(outcome);
      return;
    }
    activatePlan(plan.id, method);
    setDone(true);
  }

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={breadcrumb}
        title={regularizing ? "Regularizar pagamento" : `Assinar a faixa ${plan.name}`}
        subtitle="Escolha como pagar e confira o valor antes de confirmar."
      />
      <div className="flex w-full max-w-[880px] flex-col gap-6">
        <Alert tone="info" title="Esta tela é uma simulação">
          Nenhuma cobrança é feita e nenhum dado de pagamento é pedido ou guardado. O provedor de pagamento ainda vai ser escolhido.
        </Alert>

        <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
          <Card as="div">
            <form
              noValidate
              className="flex flex-col gap-6"
              onSubmit={(e) => {
                e.preventDefault();
                pay();
              }}
            >
              <RadioGroup
                legend="Forma de pagamento"
                name="pagamento-forma"
                value={method}
                onChange={pickMethod}
                options={METHODS.map((m) => ({ value: m.value, label: PAYMENT_METHOD_LABEL[m.value], description: m.description }))}
              />

              <Field
                label="Resultado da simulação"
                htmlFor="pagamento-resultado"
                hint="Só existe nesta demonstração, para você ver cada estado da tela."
                className="sm:max-w-80"
              >
                <Select
                  value={outcome}
                  onChange={(e) => {
                    setOutcome(e.target.value as Outcome);
                    setFailure(null);
                  }}
                >
                  {OUTCOMES[method].map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </Field>

              {failure === "recusado" && (
                <Alert tone="danger" title="Pagamento recusado">
                  O banco não aprovou a cobrança no cartão. Sua faixa não mudou. Tente de novo ou escolha outra forma de pagamento.
                </Alert>
              )}
              {failure === "pix-expirado" && (
                <Alert
                  tone="warning"
                  title="O código Pix expirou"
                  action={
                    <Button
                      size="sm"
                      onClick={() => {
                        setOutcome("aprovado");
                        setFailure(null);
                      }}
                    >
                      Gerar novo código
                    </Button>
                  }
                >
                  A autorização não foi concluída a tempo no aplicativo do banco. Sua faixa não mudou.
                </Alert>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Link href={PLAN_SECTION_HREF} className={buttonClasses("secondary")}>
                  Cancelar
                </Link>
                <Button variant="primary" type="submit">
                  {failure === "recusado" ? "Tentar de novo" : "Simular pagamento"}
                </Button>
              </div>
            </form>
          </Card>

          <Card as="div">
            <CardHeader title="Resumo" />
            <dl className="flex flex-col gap-2 type-body-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-text-secondary">Faixa</dt>
                <dd className="text-right font-medium text-text">
                  {plan.name}, {limit}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-secondary">Forma de pagamento</dt>
                <dd className="text-right font-medium text-text">{PAYMENT_METHOD_LABEL[method]}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-secondary">Próxima cobrança</dt>
                <dd className="text-right font-medium text-text">{nextMonthLabel()}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-t border-border pt-4">
                <dt className="font-medium text-text">Hoje</dt>
                <dd className="type-h4 tabular-nums">{fmtPrice(plan.monthlyPrice)}</dd>
              </div>
            </dl>
            <p className="type-body-sm text-text-secondary">
              Cobrança mensal de {fmtPrice(plan.monthlyPrice)}. Você cancela quando quiser em Configurações, Meu plano.
            </p>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
