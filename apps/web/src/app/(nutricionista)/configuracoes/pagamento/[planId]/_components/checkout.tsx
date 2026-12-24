"use client";

import type { CardInput } from "@nutrindo/api";
import { CircleCheck } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { NotFoundState } from "@/components/domain/not-found-state";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Segmented } from "@/components/ui/segmented";
import { PageSkeleton, Skeleton } from "@/components/ui/skeleton";
import { trackConversion } from "@/lib/analytics/conversion";
import { useViewer } from "@/lib/api/viewer";
import {
  PAYMENT_METHOD_LABEL,
  PLAN_SECTION_HREF,
  comparePlans,
  findPlan,
  fmtPrice,
  getPlan,
  patientLimitLabel,
  type Plan,
} from "@/lib/billing/plans";
import {
  subscriptionErrorMessage,
  useSubscription,
  useSubscriptionActions,
  useUpgradePix,
  useUpgradeQuote,
  type Subscription,
} from "@/lib/billing/subscription";
import { fmtDayMonth, plural } from "@/lib/format";
import { PaymentStatus } from "./payment-status";
import { PixPayment } from "./pix-payment";

// O formulário do Mercado Pago só roda no navegador.
const CardForm = dynamic(() => import("./card-form").then((m) => m.CardForm), {
  ssr: false,
  loading: () => <Skeleton className="h-[420px] w-full" />,
});

/** Sem a chave pública, o formulário de cartão não carrega. */
const CARD_AVAILABLE = Boolean(process.env.NEXT_PUBLIC_MP_PUBLIC_KEY?.trim());

const UNAVAILABLE = "O pagamento está indisponível no momento. Tente mais tarde.";

type Mode = "assinar" | "subida" | "regularizar";

const BREADCRUMB = [{ label: "Configurações", href: PLAN_SECTION_HREF }, { label: "Pagamento" }];

/**
 * Contratar: faixa maior que a atual, ou assinar de novo depois de cancelar (quem cancelou uma fora de oferta
 * assina qualquer uma à venda). Subir: assinatura ativa e em dia. Regularizar: a faixa atual, mesmo fora de oferta.
 */
function modeOf(plan: Plan, current: Plan, subscription: Subscription): Mode | null {
  const overdue = subscription.overdueSince !== null;
  if (overdue) return plan.id === current.id ? "regularizar" : null;
  if (!plan.offered) return null;
  if (subscription.status === "active") return comparePlans(plan.id, current.id) > 0 ? "subida" : null;
  if (comparePlans(plan.id, current.id) > 0) return "assinar";
  return subscription.status === "canceled" && (plan.id === current.id || !current.offered) ? "assinar" : null;
}

/**
 * Tela de pagamento da assinatura. O pagamento acontece na própria tela, com o formulário seguro do
 * Mercado Pago: o Nutrindo recebe só o token do cartão. Na subida de faixa, a pessoa paga na hora a
 * diferença proporcional (calculada no servidor), com cartão ou Pix, e a assinatura passa ao valor novo
 * na próxima cobrança.
 */
export function Checkout({ planId }: { planId: string }) {
  const subscription = useSubscription();
  const plan = findPlan(planId);
  // Subida que ficou para a próxima cobrança (diferença abaixo do mínimo): a data em que a faixa começa.
  const [scheduledFor, setScheduledFor] = useState<string | null>(null);
  // Pagamento enviado: a tela mostra o resultado (que acompanha o servidor) em vez do formulário.
  const [submitted, setSubmitted] = useState(false);
  // Diferença no cartão que o Mercado Pago deixou em análise: a faixa muda pelo webhook.
  const [inReview, setInReview] = useState(false);
  // Pix na tela: quando ele é aprovado, a faixa muda e a tela mostra o resultado.
  const [pixShown, setPixShown] = useState(false);
  const onPixShown = useCallback(() => setPixShown(true), [setPixShown]);
  const offeredPlanId = plan?.offered && plan.monthlyPrice > 0 ? plan.id : null;

  useEffect(() => {
    if (offeredPlanId) trackConversion({ name: "checkout_aberto", props: { faixa: offeredPlanId } });
  }, [offeredPlanId]);

  const notFound = (
    <PageContainer>
      <NotFoundState title="Faixa não encontrada" backHref={PLAN_SECTION_HREF} backLabel="Voltar para Meu plano" />
    </PageContainer>
  );
  if (!plan || plan.monthlyPrice === 0) return notFound;

  if (scheduledFor) {
    return (
      <PageContainer>
        <PageHeader breadcrumb={BREADCRUMB} title="Pagamento" />
        <Card className="w-full max-w-[880px] items-center py-12 text-center sm:py-12">
          <CircleCheck aria-hidden="true" className="size-12 text-success" strokeWidth={1.5} />
          <div className="flex max-w-[440px] flex-col gap-2">
            <h2 className="font-serif text-2xl font-medium tracking-tight text-text">Mudança agendada</h2>
            <p className="type-body text-text-secondary">
              A faixa {plan.name}, com {patientLimitLabel(plan)}, começa em {fmtDayMonth(scheduledFor)}, já com a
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
  // Sem a assinatura, a tela trataria a conta como gratuita e ofereceria assinar de novo.
  if (subscription.isError) {
    return (
      <PageContainer>
        <PageHeader breadcrumb={BREADCRUMB} title="Pagamento" />
        <ErrorState onRetry={() => void subscription.refetch()} />
      </PageContainer>
    );
  }

  const current = getPlan(subscription.planId);
  const mode = modeOf(plan, current, subscription);
  if (submitted || (pixShown && !mode) || (mode === "assinar" && subscription.pending?.state === "processando")) {
    return (
      <PaymentStatus
        inReview={inReview}
        onRetry={() => {
          setSubmitted(false);
          setInReview(false);
          setPixShown(false);
        }}
      />
    );
  }
  if (!mode) {
    // Fora de oferta, a faixa só existe para quem já está nela.
    if (!plan.offered && plan.id !== current.id) return notFound;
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

  return (
    <CheckoutForm
      mode={mode}
      plan={plan}
      current={current}
      subscription={subscription}
      onScheduled={setScheduledFor}
      onSubmitted={(review) => {
        setInReview(review);
        setSubmitted(true);
      }}
      onPixShown={onPixShown}
    />
  );
}

function CheckoutForm({
  mode,
  plan,
  current,
  subscription,
  onScheduled,
  onSubmitted,
  onPixShown,
}: {
  mode: Mode;
  plan: Plan;
  current: Plan;
  subscription: Subscription;
  onScheduled: (date: string) => void;
  onSubmitted: (inReview: boolean) => void;
  onPixShown: () => void;
}) {
  // Só para esconder o campo de e-mail do formulário: o servidor usa o e-mail da sessão.
  const viewerEmail = useViewer().data?.email;
  const { startCheckout, upgrade, regularize } = useSubscriptionActions();
  const quoteQuery = useUpgradeQuote(plan.id, mode === "subida");
  const quote = quoteQuery.data;
  const pixQuery = useUpgradePix(plan.id, mode === "subida");
  // Formulário de cartão novo (token novo) a cada tentativa que falha.
  const [brickKey, setBrickKey] = useState(0);
  const [cardError, setCardError] = useState<string | null>(null);
  const [chosenMethod, setChosenMethod] = useState<"card" | "pix" | null>(null);
  const cardErrorRef = useRef<HTMLDivElement>(null);

  // Recusa: o formulário volta limpo e o aviso fica acima dele, fora da tela no celular. Leva o olhar e o foco até o aviso.
  useEffect(() => {
    if (!cardError) return;
    cardErrorRef.current?.scrollIntoView({ block: "start" });
    cardErrorRef.current?.focus({ preventScroll: true });
  }, [cardError, brickKey]);

  const price = fmtPrice(plan.monthlyPrice);
  const nextCharge = quote ? fmtDayMonth(quote.nextChargeAt) : subscription.nextChargeAt ? fmtDayMonth(subscription.nextChargeAt) : null;
  const pix = (upgrade.data?.kind === "pix" ? upgrade.data.pix : null) ?? pixQuery.data ?? null;
  const method = CARD_AVAILABLE ? (chosenMethod ?? (pix ? "pix" : "card")) : "pix";

  function failCard(message: string) {
    setCardError(message);
    setBrickKey((k) => k + 1);
  }

  async function payWithCard(card: CardInput) {
    setCardError(null);
    try {
      let inReview = false;
      if (mode === "assinar") {
        await startCheckout.mutateAsync({ planId: plan.id, cardToken: card.token });
      } else if (mode === "regularizar") {
        await regularize.mutateAsync({ cardToken: card.token });
      } else {
        const result = await upgrade.mutateAsync({ planId: plan.id, payment: { method: "card", card } });
        if (result.kind === "rejected") return failCard(result.message);
        inReview = result.kind === "processing";
      }
      onSubmitted(inReview);
    } catch (e) {
      failCard(
        subscriptionErrorMessage(
          e,
          mode === "assinar" ? "Não foi possível concluir a assinatura. Tente de novo." : "Não foi possível concluir o pagamento. Tente de novo.",
        ),
      );
    }
  }

  function schedule() {
    if (!quote) return;
    const startsAt = quote.nextChargeAt;
    upgrade.mutate({ planId: plan.id }, { onSuccess: (r) => r.kind === "scheduled" && onScheduled(startsAt) });
  }

  const cardAlert = cardError && (
    <div ref={cardErrorRef} tabIndex={-1} className="scroll-mt-24">
      <Alert tone="danger">
        <p>{cardError}</p>
        <p>Por segurança, o formulário foi limpo. Preencha de novo ou use outro cartão.</p>
      </Alert>
    </div>
  );

  const cardForm = (amount: number, submitLabel: string) =>
    !CARD_AVAILABLE ? (
      <Alert tone="info">{UNAVAILABLE}</Alert>
    ) : !viewerEmail ? (
      <Skeleton className="h-[420px] w-full" />
    ) : (
      <CardForm key={brickKey} amount={amount} payerEmail={viewerEmail} submitLabel={submitLabel} onSubmit={payWithCard} />
    );

  const header =
    mode === "subida"
      ? { title: `Mudar para a faixa ${plan.name}`, subtitle: "Confira o valor antes de pagar." }
      : mode === "regularizar"
        ? {
            title: "Regularizar pagamento",
            subtitle: `Informe um cartão${subscription.overdueUntil ? ` até ${fmtDayMonth(subscription.overdueUntil)}` : ""} para continuar na faixa ${plan.name}, de ${price} por mês. Ele substitui o cartão atual da assinatura.`,
          }
        : { title: `Assinar a faixa ${plan.name}`, subtitle: "Informe o cartão de crédito aqui mesmo, sem sair do Nutrindo." };

  return (
    <PageContainer>
      <PageHeader breadcrumb={BREADCRUMB} title={header.title} subtitle={header.subtitle} />
      <div className="grid w-full max-w-[880px] items-start gap-6 lg:grid-cols-[1fr_320px]">
        <Card as="div">
          <div className="flex flex-col gap-6">
            {mode === "assinar" && (
              <>
                {subscription.pending?.state === "recusado" && (
                  <Alert tone="danger">O cartão da sua tentativa anterior não foi aprovado. Tente com outro cartão.</Alert>
                )}
                {subscription.status === "canceled" && subscription.paidUntil && (plan.id === current.id || !current.offered) && (
                  <Alert tone="info">
                    Sua faixa {current.name} vale até {fmtDayMonth(subscription.paidUntil)}. A nova assinatura começa a cobrar hoje.
                  </Alert>
                )}
                <div className="flex flex-col gap-2">
                  <p className="type-body-sm font-medium text-text">Forma de pagamento</p>
                  <p className="type-body-sm text-text-secondary">Cartão de crédito, com cobrança automática todo mês.</p>
                </div>
                {cardAlert}
                {cardForm(plan.monthlyPrice, `Assinar por ${price} por mês`)}
              </>
            )}
            {mode === "regularizar" && (
              <>
                {cardAlert}
                {cardForm(plan.monthlyPrice, "Atualizar cartão")}
              </>
            )}
            {mode === "subida" && quoteQuery.isPending && <p className="type-body text-text-secondary">Calculando o valor…</p>}
            {mode === "subida" && quoteQuery.error && (
              <Alert
                tone="danger"
                action={
                  <Button size="sm" disabled={quoteQuery.isFetching} onClick={() => void quoteQuery.refetch()}>
                    {quoteQuery.isFetching ? "Calculando…" : "Tentar de novo"}
                  </Button>
                }
              >
                {subscriptionErrorMessage(quoteQuery.error, "Não foi possível calcular o valor. Tente de novo.")}
              </Alert>
            )}
            {mode === "subida" && quote?.chargeNow && (
              <>
                <div className="flex flex-col gap-2">
                  <p className="type-body text-text">
                    Hoje você paga só a diferença entre as faixas {current.name} e {plan.name} pelos{" "}
                    {plural(quote.remainingDays, "dia que falta", "dias que faltam")} até a próxima cobrança, em {nextCharge}:{" "}
                    <strong className="font-semibold">{fmtPrice(quote.amount)}</strong>.
                  </p>
                  <p className="type-body-sm text-text-secondary">
                    A conta: ({price} − {fmtPrice(current.monthlyPrice)}) × {quote.remainingDays} ÷ {quote.cycleDays} dias do ciclo. A faixa{" "}
                    {plan.name} vale assim que o pagamento for aprovado. A partir de {nextCharge}, a assinatura passa a {price} por mês, no
                    mesmo cartão.
                  </p>
                </div>
                <Segmented
                  label="Forma de pagamento"
                  value={method}
                  onChange={(m) => {
                    setCardError(null);
                    if (upgrade.error) upgrade.reset();
                    setChosenMethod(m);
                  }}
                  options={[
                    { value: "card", label: "Cartão de crédito", disabled: !CARD_AVAILABLE, reason: "Indisponível no momento" },
                    { value: "pix", label: "Pix" },
                  ]}
                />
                {method === "card" && (
                  <>
                    {cardAlert}
                    {cardForm(quote.amount, `Pagar ${fmtPrice(quote.amount)}`)}
                  </>
                )}
                {method === "pix" &&
                  (pix ? (
                    <PixPayment
                      pix={pix}
                      onShown={onPixShown}
                      onUseCard={() => setChosenMethod("card")}
                      onExpired={() => {
                        upgrade.reset();
                        void quoteQuery.refetch();
                        void pixQuery.refetch();
                      }}
                    />
                  ) : (
                    <div className="flex flex-col items-start gap-4">
                      <p className="type-body-sm text-text-secondary">Pague com o app do seu banco. O código vale até 1 hora.</p>
                      {upgrade.error && (
                        <Alert tone="danger">{subscriptionErrorMessage(upgrade.error, "Não foi possível gerar o Pix. Tente de novo.")}</Alert>
                      )}
                      <Button
                        variant="primary"
                        disabled={upgrade.isPending}
                        onClick={() => upgrade.mutate({ planId: plan.id, payment: { method: "pix" } })}
                      >
                        {upgrade.isPending ? "Gerando o Pix…" : `Gerar Pix de ${fmtPrice(quote.amount)}`}
                      </Button>
                    </div>
                  ))}
              </>
            )}
            {mode === "subida" && quote && !quote.chargeNow && (
              <>
                <p className="type-body text-text-secondary">
                  Faltam poucos dias para a próxima cobrança, em {nextCharge}, e a diferença fica abaixo do mínimo para cobrar agora. A faixa{" "}
                  {plan.name} começa em {nextCharge}, já com a cobrança de {price} por mês. Até lá, você continua na faixa {current.name}.
                </p>
                {upgrade.error && (
                  <Alert tone="danger">{subscriptionErrorMessage(upgrade.error, "Não foi possível mudar de faixa. Tente de novo.")}</Alert>
                )}
              </>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
              <Link href={PLAN_SECTION_HREF} className={buttonClasses("secondary")}>
                Cancelar
              </Link>
              {mode === "subida" && quote && !quote.chargeNow && (
                <Button variant="primary" disabled={upgrade.isPending} onClick={schedule}>
                  {upgrade.isPending ? "Agendando…" : "Agendar mudança"}
                </Button>
              )}
            </div>
          </div>
        </Card>

        {mode !== "regularizar" && (
          // Em coluna única, o resumo e o aceite dos Termos vêm antes do formulário e do botão de pagar.
          <Card as="div" className="order-first lg:order-none">
            <CardHeader title="Resumo" />
            <dl className="flex flex-col gap-2 type-body-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-text-secondary">Faixa</dt>
                <dd className="text-right font-medium text-text">
                  {plan.name}, {patientLimitLabel(plan)}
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
            <p className="type-body-sm text-text-secondary">
              Ao pagar, você concorda com os{" "}
              <a
                href="/termos-do-assinante"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-primary underline underline-offset-4"
              >
                Termos do assinante
              </a>
              , que incluem a devolução em até 7 dias.
            </p>
          </Card>
        )}
      </div>
    </PageContainer>
  );
}
