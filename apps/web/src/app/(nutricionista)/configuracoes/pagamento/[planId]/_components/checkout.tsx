"use client";

import { emailSchema } from "@nutrindo/core";
import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { NotFoundState } from "@/components/domain/not-found-state";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { PageSkeleton } from "@/components/ui/skeleton";
import { useViewer } from "@/lib/api/viewer";
import { PAYMENT_METHOD_LABEL, PLAN_SECTION_HREF, findPlan, fmtPrice, getPlan, type Plan } from "@/lib/billing/plans";
import {
  subscriptionErrorMessage,
  useSubscription,
  useSubscriptionActions,
  useUpgradeQuote,
  type Subscription,
} from "@/lib/billing/subscription";
import { fmtDayMonth, fmtNumber, fmtTime, plural } from "@/lib/format";

type Mode = "assinar" | "subida" | "regularizar";

const BREADCRUMB = [{ label: "Configurações", href: PLAN_SECTION_HREF }, { label: "Pagamento" }];

/** Contratar: faixa maior que a gratuita, ou assinar de novo depois de cancelar. Subir: assinatura ativa e em dia. */
function modeOf(plan: Plan, current: Plan, subscription: Subscription): Mode | null {
  const overdue = subscription.overdueSince !== null;
  if (subscription.status === "active") {
    if (overdue) return plan.id === current.id ? "regularizar" : null;
    return plan.maxPatients > current.maxPatients ? "subida" : null;
  }
  if (plan.maxPatients > current.maxPatients) return "assinar";
  return subscription.status === "canceled" && plan.id === current.id ? "assinar" : null;
}

/**
 * Tela de pagamento da assinatura. O pagamento acontece no Mercado Pago (checkout hospedado): o Nutrindo
 * não pede nem guarda dado de cartão. Na subida de faixa, a pessoa paga na hora a diferença proporcional
 * (calculada no servidor) e a assinatura passa ao valor novo na próxima cobrança.
 */
export function Checkout({ planId }: { planId: string }) {
  const subscription = useSubscription();
  const plan = findPlan(planId);
  // Subida que ficou para a próxima cobrança (diferença abaixo do mínimo): a data em que a faixa começa.
  const [scheduledFor, setScheduledFor] = useState<string | null>(null);

  if (!plan || plan.monthlyPrice === 0) {
    return (
      <PageContainer>
        <NotFoundState title="Faixa não encontrada" backHref={PLAN_SECTION_HREF} backLabel="Voltar para Meu plano" />
      </PageContainer>
    );
  }

  if (scheduledFor) {
    return (
      <PageContainer>
        <PageHeader breadcrumb={BREADCRUMB} title="Pagamento" />
        <Card className="w-full max-w-[880px] items-center py-12 text-center sm:py-12">
          <CircleCheck aria-hidden="true" className="size-12 text-success" strokeWidth={1.5} />
          <div className="flex max-w-[440px] flex-col gap-2">
            <h2 className="font-serif text-2xl font-medium tracking-tight text-text">Mudança agendada</h2>
            <p className="type-body text-text-secondary">
              A faixa {plan.name}, com até {fmtNumber(plan.maxPatients)} pacientes, começa em {fmtDayMonth(scheduledFor)}, já com a
              cobrança de {fmtPrice(plan.monthlyPrice)} por mês.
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

  if (subscription.isPending) return <PageSkeleton />;

  const current = getPlan(subscription.planId);
  const mode = modeOf(plan, current, subscription);
  if (!mode) {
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

  return <CheckoutForm mode={mode} plan={plan} current={current} subscription={subscription} onScheduled={setScheduledFor} />;
}

function CheckoutForm({
  mode,
  plan,
  current,
  subscription,
  onScheduled,
}: {
  mode: Mode;
  plan: Plan;
  current: Plan;
  subscription: Subscription;
  onScheduled: (date: string) => void;
}) {
  const viewerEmail = useViewer().data?.email ?? "";
  const { startCheckout, upgrade, regularize } = useSubscriptionActions();
  const quoteQuery = useUpgradeQuote(plan.id, mode === "subida");
  const quote = quoteQuery.data;
  const [email, setEmail] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const payerEmail = email ?? viewerEmail;
  const emailError = mode === "assinar" && submitted && !emailSchema.safeParse(payerEmail).success ? "Informe o e-mail da sua conta no Mercado Pago." : null;
  const mutation = mode === "subida" ? upgrade : mode === "regularizar" ? regularize : startCheckout;
  // Depois do sucesso com link, a página está indo para o Mercado Pago.
  const redirecting = mode === "subida" ? Boolean(upgrade.data?.url) : mutation.isSuccess;
  const busy = mutation.isPending || redirecting;
  const pendingPlan = subscription.pending ? getPlan(subscription.pending.planId) : null;
  const price = fmtPrice(plan.monthlyPrice);
  const nextCharge = quote ? fmtDayMonth(quote.nextChargeAt) : subscription.nextChargeAt ? fmtDayMonth(subscription.nextChargeAt) : null;
  const openUpgrade = subscription.upgrade?.planId === plan.id ? subscription.upgrade : null;

  function submit() {
    if (mode === "subida") {
      if (!quote) return;
      const startsAt = quote.nextChargeAt;
      upgrade.mutate({ planId: plan.id }, { onSuccess: ({ url }) => !url && onScheduled(startsAt) });
      return;
    }
    if (mode === "regularizar") {
      regularize.mutate();
      return;
    }
    setSubmitted(true);
    if (!emailSchema.safeParse(payerEmail).success) return;
    startCheckout.mutate({ planId: plan.id, payerEmail: payerEmail.trim() });
  }

  const header =
    mode === "subida"
      ? { title: `Mudar para a faixa ${plan.name}`, subtitle: "Confira o valor antes de confirmar." }
      : mode === "regularizar"
        ? { title: "Regularizar pagamento", subtitle: `Atualize o cartão no Mercado Pago para continuar na faixa ${plan.name}.` }
        : { title: `Assinar a faixa ${plan.name}`, subtitle: "Você conclui o pagamento no Mercado Pago e volta para o Nutrindo." };

  return (
    <PageContainer>
      <PageHeader breadcrumb={BREADCRUMB} title={header.title} subtitle={header.subtitle} />
      <div className="grid w-full max-w-[880px] items-start gap-6 lg:grid-cols-[1fr_320px]">
        <Card as="div">
          <form
            noValidate
            className="flex flex-col gap-6"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            {mode === "assinar" && (
              <>
                {pendingPlan && (
                  <Alert tone="info">Você já começou a assinatura da faixa {pendingPlan.name}. Se continuar, ela é substituída por esta.</Alert>
                )}
                {subscription.status === "canceled" && subscription.paidUntil && plan.id === subscription.planId && (
                  <Alert tone="info">
                    Sua faixa {plan.name} vale até {fmtDayMonth(subscription.paidUntil)}. A nova assinatura começa a cobrar hoje.
                  </Alert>
                )}
                <Field
                  label="E-mail da sua conta Mercado Pago"
                  htmlFor="pagamento-email"
                  hint="O Mercado Pago só aprova o pagamento se este for o e-mail da sua conta lá."
                  error={emailError}
                  className="sm:max-w-96"
                >
                  <Input type="email" autoComplete="email" value={payerEmail} onChange={(e) => setEmail(e.target.value)} />
                </Field>
                <div className="flex flex-col gap-2">
                  <p className="type-body-sm font-medium text-text">Forma de pagamento</p>
                  <p className="type-body-sm text-text-secondary">
                    Cartão de crédito, com cobrança automática todo mês. Você informa o cartão no ambiente seguro do Mercado Pago: o Nutrindo não
                    vê nem guarda o número.
                  </p>
                </div>
              </>
            )}
            {mode === "subida" && quoteQuery.isPending && <p className="type-body text-text-secondary">Calculando o valor…</p>}
            {mode === "subida" && quoteQuery.error && (
              <Alert tone="danger">{subscriptionErrorMessage(quoteQuery.error, "Não foi possível calcular o valor. Tente de novo.")}</Alert>
            )}
            {mode === "subida" && quote?.chargeNow && (
              <>
                {openUpgrade && (
                  <Alert tone="info">
                    Você já abriu o pagamento da diferença. Se ainda não pagou, é só continuar: o valor vale até{" "}
                    {fmtTime(openUpgrade.expiresAt)}.
                  </Alert>
                )}
                <div className="flex flex-col gap-2">
                  <p className="type-body text-text">
                    Hoje você paga só a diferença entre as faixas {current.name} e {plan.name} pelos{" "}
                    {plural(quote.remainingDays, "dia que falta", "dias que faltam")} até a próxima cobrança, em {nextCharge}:{" "}
                    <strong className="font-semibold">{fmtPrice(quote.amount)}</strong>.
                  </p>
                  <p className="type-body-sm text-text-secondary">
                    A conta: ({price} − {fmtPrice(current.monthlyPrice)}) × {quote.remainingDays} ÷ {quote.cycleDays} dias do ciclo. A faixa{" "}
                    {plan.name} vale assim que o Mercado Pago aprovar o pagamento. A partir de {nextCharge}, a assinatura passa a {price} por
                    mês, no mesmo cartão.
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  <p className="type-body-sm font-medium text-text">Forma de pagamento</p>
                  <p className="type-body-sm text-text-secondary">
                    Cartão de crédito ou Pix, no ambiente seguro do Mercado Pago. O valor vale por 1 hora; depois disso, ele é calculado de
                    novo.
                  </p>
                </div>
              </>
            )}
            {mode === "subida" && quote && !quote.chargeNow && (
              <p className="type-body text-text-secondary">
                Faltam poucos dias para a próxima cobrança, em {nextCharge}, e a diferença fica abaixo do mínimo para cobrar agora. A faixa{" "}
                {plan.name} começa em {nextCharge}, já com a cobrança de {price} por mês. Até lá, você continua na faixa {current.name}.
              </p>
            )}

            {mutation.error && (
              <Alert tone="danger">
                {subscriptionErrorMessage(
                  mutation.error,
                  mode === "subida" ? "Não foi possível mudar de faixa. Tente de novo." : "Não foi possível abrir o pagamento. Tente de novo.",
                )}
              </Alert>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
              <Link href={PLAN_SECTION_HREF} className={buttonClasses("secondary")}>
                Cancelar
              </Link>
              <Button variant="primary" type="submit" disabled={busy || (mode === "subida" && !quote)}>
                {mode === "subida"
                  ? busy
                    ? quote?.chargeNow
                      ? "Abrindo o Mercado Pago…"
                      : "Agendando…"
                    : !quote
                      ? "Mudar de faixa"
                      : quote.chargeNow
                        ? `Pagar ${fmtPrice(quote.amount)} no Mercado Pago`
                        : "Agendar mudança"
                  : busy
                    ? "Abrindo o Mercado Pago…"
                    : mode === "regularizar"
                      ? "Ir para o Mercado Pago"
                      : "Continuar para o Mercado Pago"}
              </Button>
            </div>
          </form>
        </Card>

        {mode !== "regularizar" && (
          <Card as="div">
            <CardHeader title="Resumo" />
            <dl className="flex flex-col gap-2 type-body-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-text-secondary">Faixa</dt>
                <dd className="text-right font-medium text-text">
                  {plan.name}, até {fmtNumber(plan.maxPatients)} pacientes
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-secondary">Forma de pagamento</dt>
                <dd className="text-right font-medium text-text">
                  {mode === "subida" && quote?.chargeNow ? "Cartão ou Pix" : PAYMENT_METHOD_LABEL.cartao}
                </dd>
              </div>
              {mode === "subida" ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-text-secondary">{nextCharge ? `A partir de ${nextCharge}` : "Depois"}</dt>
                  <dd className="text-right font-medium text-text">{price} todo mês</dd>
                </div>
              ) : (
                <div className="flex justify-between gap-4">
                  <dt className="text-text-secondary">Depois</dt>
                  <dd className="text-right font-medium text-text">{price} todo mês</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-4 border-t border-border pt-4">
                <dt className="font-medium text-text">Hoje</dt>
                <dd className="type-h4 tabular-nums">
                  {mode !== "subida" ? price : !quote ? "–" : fmtPrice(quote.chargeNow ? quote.amount : 0)}
                </dd>
              </div>
            </dl>
            <p className="type-body-sm text-text-secondary">Você cancela quando quiser em Configurações, Meu plano.</p>
          </Card>
        )}
      </div>
    </PageContainer>
  );
}
