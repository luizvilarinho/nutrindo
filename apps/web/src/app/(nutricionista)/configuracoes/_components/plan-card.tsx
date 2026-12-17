"use client";

import { Mail } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Meter } from "@/components/ui/meter";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { usePlanLimit } from "@/lib/billing/limit";
import {
  CONTACT_TIER,
  PAYMENT_METHOD_LABEL,
  PLANS,
  PLAN_SECTION_ID,
  contactHref,
  fmtPrice,
  getPlan,
  type Plan,
} from "@/lib/billing/plans";
import { subscriptionErrorMessage, useSubscription, useSubscriptionActions } from "@/lib/billing/subscription";
import { usePatientUsage } from "@/lib/billing/usage";
import { cn } from "@/lib/cn";
import { fmtDayMonth, fmtNumber, fmtTime } from "@/lib/format";

const TIER = "flex flex-col gap-4 rounded-md border p-4";

function checkoutHref(plan: Plan): string {
  return `/configuracoes/pagamento/${plan.id}`;
}

function priceLabel(plan: Plan): string {
  return plan.monthlyPrice === 0 ? "Sem custo" : `${fmtPrice(plan.monthlyPrice)} por mês`;
}

/** "Meu plano": faixa atual, uso de pacientes diante do limite, comparação das faixas e troca. */
export function PlanCard() {
  const subscription = useSubscription();
  const { cancelScheduledChange } = useSubscriptionActions();
  const toast = useToast();
  const { plan: current, count, level } = usePlanLimit();
  const counting = usePatientUsage();
  const [target, setTarget] = useState<Plan | null>(null);

  const paid = current.monthlyPrice > 0;
  const overdue = subscription.overdueSince !== null;
  const canceled = subscription.status === "canceled";
  const scheduled = subscription.scheduledPlanId ? getPlan(subscription.scheduledPlanId) : null;
  const pending = subscription.pending ? { plan: getPlan(subscription.pending.planId), state: subscription.pending.state } : null;
  const upgrade = subscription.upgrade ? { plan: getPlan(subscription.upgrade.planId), expiresAt: subscription.upgrade.expiresAt } : null;
  const changeDate = subscription.nextChargeAt ? fmtDayMonth(subscription.nextChargeAt) : null;
  const paidUntil = subscription.paidUntil ? fmtDayMonth(subscription.paidUntil) : null;
  const validity =
    scheduled && subscription.scheduledAt
      ? `Válida até ${fmtDayMonth(subscription.scheduledAt)}`
      : canceled && paidUntil
        ? `Válida até ${paidUntil}`
        : changeDate
          ? `Próxima cobrança em ${changeDate}`
          : null;
  // Um único botão primário: a faixa logo acima da atual.
  const nextUp = PLANS.find((p) => p.maxPatients > current.maxPatients);
  const usage = `${fmtNumber(count)} de ${fmtNumber(current.maxPatients)} pacientes`;

  // A seção monta depois dos dados, quando o navegador já tentou a âncora: rola até ela e leva o foco.
  useEffect(() => {
    if (window.location.hash !== `#${PLAN_SECTION_ID}`) return;
    const section = document.getElementById(PLAN_SECTION_ID);
    section?.scrollIntoView({ block: "start" });
    section?.focus({ preventScroll: true });
  }, []);

  // Sem a assinatura e a contagem, a faixa e o uso seriam os padrões (Inicial, 0 pacientes), não os reais.
  if (subscription.isError || subscription.isPending || counting.isPending) {
    return (
      <Card id={PLAN_SECTION_ID} tabIndex={-1} aria-labelledby="meu-plano-titulo" className="scroll-mt-24">
        <CardHeader id="meu-plano-titulo" title="Meu plano" description="Sua assinatura do Nutrindo. Seus pacientes usam de graça." />
        {subscription.isError || counting.isError ? (
          <ErrorState
            compact
            onRetry={() => {
              if (subscription.isError) void subscription.refetch();
              if (counting.isError) counting.refetch();
            }}
          />
        ) : (
          <div aria-busy="true" className="grid gap-4 sm:grid-cols-2 sm:gap-6">
            <span className="sr-only">Carregando</span>
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        )}
      </Card>
    );
  }

  return (
    <Card id={PLAN_SECTION_ID} tabIndex={-1} aria-labelledby="meu-plano-titulo" className="scroll-mt-24">
      <CardHeader
        id="meu-plano-titulo"
        title="Meu plano"
        description="Sua assinatura do Nutrindo. Seus pacientes usam de graça."
      />

      {subscription.overdueUntil && (
        <Alert
          tone="danger"
          title="Não conseguimos concluir o pagamento da sua assinatura"
          action={
            <Link href={checkoutHref(current)} className={buttonClasses("secondary", "sm")}>
              Regularizar pagamento
            </Link>
          }
        >
          Regularize até {fmtDayMonth(subscription.overdueUntil)} para continuar na faixa {current.name}. Até lá
          nada muda, e seus dados continuam guardados.
        </Alert>
      )}
      {pending?.state === "processando" && (
        <Alert tone="info" title={`Estamos confirmando o pagamento da faixa ${pending.plan.name}`}>
          Assim que o pagamento for confirmado, a faixa muda sozinha. Pode levar alguns minutos.
        </Alert>
      )}
      {pending?.state === "recusado" && (
        <Alert
          tone="danger"
          title={`O pagamento da faixa ${pending.plan.name} não foi aprovado`}
          action={
            <Link href={checkoutHref(pending.plan)} className={buttonClasses("secondary", "sm")}>
              Tentar de novo
            </Link>
          }
        >
          Sua faixa não mudou.
        </Alert>
      )}
      {upgrade && (
        <Alert
          tone="info"
          title={`Aguardando o pagamento da diferença para a faixa ${upgrade.plan.name}`}
          action={
            <Link href={checkoutHref(upgrade.plan)} className={buttonClasses("secondary", "sm")}>
              Pagar a diferença
            </Link>
          }
        >
          Se você já pagou, a faixa muda assim que o pagamento for confirmado. Se ainda não, pague até {fmtTime(upgrade.expiresAt)} com cartão ou Pix.
        </Alert>
      )}
      {scheduled && (
        <Alert
          tone="info"
          title={`Mudança para a faixa ${scheduled.name} agendada${subscription.scheduledAt ? ` para ${fmtDayMonth(subscription.scheduledAt)}` : ""}`}
          action={
            <Button
              size="sm"
              disabled={cancelScheduledChange.isPending}
              onClick={() =>
                cancelScheduledChange.mutate(undefined, {
                  onError: (e) => toast(subscriptionErrorMessage(e, "Não foi possível desfazer. Tente de novo."), "info"),
                })
              }
            >
              Desfazer
            </Button>
          }
        >
          Até lá você continua na faixa {current.name}.
        </Alert>
      )}
      {canceled && (
        <Alert
          tone="info"
          title="Assinatura cancelada"
          action={
            <Link href={checkoutHref(current)} className={buttonClasses("secondary", "sm")}>
              Assinar de novo
            </Link>
          }
        >
          Você continua na faixa {current.name} até {paidUntil}, porque esse período já está pago. Depois passa para a faixa Inicial, sem
          cobrança.
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 sm:gap-6">
        <div className="flex flex-col gap-2">
          <p className="type-caption text-text-tertiary">Faixa atual</p>
          <p className="type-h3">{current.name}</p>
          <p className="type-body-sm text-text-secondary tabular-nums">
            {priceLabel(current)}
            {paid && subscription.method ? ` · ${PAYMENT_METHOD_LABEL[subscription.method]}` : ""}
          </p>
          {paid && validity && <p className="type-body-sm text-text-secondary">{validity}</p>}
        </div>
        <div className="flex flex-col gap-2">
          <p className="type-caption text-text-tertiary">Uso</p>
          <p className={cn("type-body font-medium tabular-nums", level === "ok" ? "text-text" : "text-warning-text")}>
            {usage}
            {level === "atingido" ? " · limite atingido" : level === "perto" ? " · perto do limite" : ""}
          </p>
          <Meter value={count} max={current.maxPatients} colorClass={level === "ok" ? "bg-primary" : "bg-warning"} label={`Uso: ${usage}`} />
          <p className="type-body-sm text-text-tertiary">
            {level === "atingido"
              ? "Para cadastrar mais pacientes, mude de faixa ou desative quem você não atende mais. "
              : ""}
            Contam os pacientes cadastrados e não desativados, com ou sem convite aceito.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-4 border-t border-border pt-4">
        <div className="flex flex-col">
          <h3 className="type-body font-semibold text-text">Faixas</h3>
          <p className="type-body-sm text-text-secondary">
            Todas têm os mesmos recursos. O que muda é o número de pacientes.
          </p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((plan) => {
            const isCurrent = plan.id === current.id;
            const isScheduled = plan.id === scheduled?.id;
            return (
              <li key={plan.id} className={cn(TIER, isCurrent ? "border-primary bg-primary-subtle" : "border-border")}>
                <div className="flex min-h-6 items-center justify-between gap-2">
                  <p className="type-body-sm font-semibold text-text">{plan.name}</p>
                  {isCurrent && <Badge tone="success">Faixa atual</Badge>}
                  {isScheduled && <Badge tone="info">Agendada</Badge>}
                </div>
                <div className="flex flex-col">
                  <p className="type-h3 tabular-nums">{fmtPrice(plan.monthlyPrice)}</p>
                  <p className="type-body-sm text-text-secondary">{plan.monthlyPrice === 0 ? "sem custo" : "por mês"}</p>
                </div>
                <p className="flex-1 type-body-sm text-text">Até {fmtNumber(plan.maxPatients)} pacientes</p>
                {!subscription.isPending &&
                  !isCurrent &&
                  !isScheduled &&
                  (plan.maxPatients > current.maxPatients
                    ? !overdue && (
                        <Link href={checkoutHref(plan)} className={buttonClasses(plan.id === nextUp?.id ? "primary" : "secondary")}>
                          {subscription.status === "active" ? "Mudar para esta" : "Assinar"}
                        </Link>
                      )
                    : !canceled &&
                      (!overdue || plan.monthlyPrice === 0) && <Button onClick={() => setTarget(plan)}>Mudar para esta</Button>)}
              </li>
            );
          })}
          <li className={cn(TIER, "border-border")}>
            <p className="flex min-h-6 items-center type-body-sm font-semibold text-text">{CONTACT_TIER.name}</p>
            <div className="flex flex-col">
              <p className="type-h3">Sob consulta</p>
              <p className="type-body-sm text-text-secondary">valor combinado</p>
            </div>
            <p className="flex-1 type-body-sm text-text">
              Mais de {fmtNumber(PLANS[PLANS.length - 1]?.maxPatients ?? 0)} pacientes
            </p>
            <a href={contactHref()} className={buttonClasses("secondary")}>
              <Mail aria-hidden="true" className="size-4" />
              Falar com a equipe
            </a>
          </li>
        </ul>
        <p className="type-body-sm text-text-secondary">
          Você muda de faixa ou cancela aqui mesmo, quando quiser, e pode exportar seus dados antes e depois.
        </p>
      </div>

      {target && (
        <ChangeDialog
          current={current}
          target={target}
          count={count}
          changeDate={changeDate}
          overdue={overdue}
          onClose={() => setTarget(null)}
        />
      )}
    </Card>
  );
}

/**
 * Mudança para uma faixa menor: agenda a descida paga para a próxima cobrança, ou cancela a assinatura
 * (faixa gratuita). Acima do limite da faixa nova, avisa sem bloquear: nada é apagado nem desativado.
 */
function ChangeDialog({
  current,
  target,
  count,
  changeDate,
  overdue,
  onClose,
}: {
  current: Plan;
  target: Plan;
  count: number;
  changeDate: string | null;
  overdue: boolean;
  onClose: () => void;
}) {
  const { scheduleDowngrade, cancel } = useSubscriptionActions();
  const free = target.monthlyPrice === 0;
  const mutation = free ? cancel : scheduleDowngrade;
  const excess = count - target.maxPatients;

  function confirm() {
    if (free) cancel.mutate(undefined, { onSuccess: onClose });
    else scheduleDowngrade.mutate({ planId: target.id }, { onSuccess: onClose });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={free ? "Cancelar a assinatura paga?" : `Mudar para a faixa ${target.name}?`}
      footer={
        <>
          <Button onClick={onClose} disabled={mutation.isPending}>
            Agora não
          </Button>
          <Button variant="primary" onClick={confirm} disabled={mutation.isPending}>
            {free ? "Cancelar assinatura" : "Agendar mudança"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="type-body text-text-secondary">
          {free
            ? overdue
              ? "Como o último pagamento não foi concluído, você passa para a faixa Inicial agora. Nada é apagado."
              : `A cobrança para agora. Você continua na faixa ${current.name} até ${changeDate ?? "o fim do período pago"}, porque esse período já está pago. Depois passa para a faixa Inicial, com até ${fmtNumber(target.maxPatients)} pacientes, sem cobrança. Nada é apagado. Para voltar a uma faixa paga, é só assinar de novo.`
            : `Você continua na faixa ${current.name} até ${changeDate ?? "a próxima cobrança"}. Depois passa para a faixa ${target.name}, com até ${fmtNumber(target.maxPatients)} pacientes por ${fmtPrice(target.monthlyPrice)} por mês. Nada é apagado e você pode desfazer até lá.`}
        </p>
        {excess > 0 && (
          <Alert tone="warning" title={`Você tem ${fmtNumber(count)} pacientes ativos`}>
            A faixa {target.name} vai até {fmtNumber(target.maxPatients)}. Ninguém é apagado nem desativado, mas, acima do limite, você não
            consegue cadastrar nem reativar pacientes.
          </Alert>
        )}
        {mutation.error && <Alert tone="danger">{subscriptionErrorMessage(mutation.error, "Não foi possível concluir. Tente de novo.")}</Alert>}
      </div>
    </Dialog>
  );
}
