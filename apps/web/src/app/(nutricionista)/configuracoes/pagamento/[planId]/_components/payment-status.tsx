"use client";

import { CircleCheck, CircleX, Clock, LoaderCircle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button, buttonClasses } from "@/components/ui/button";
import { PageSkeleton } from "@/components/ui/skeleton";
import { PLAN_SECTION_HREF, getPlan, isUnlimited, patientLimitLabel } from "@/lib/billing/plans";
import { useSubscription } from "@/lib/billing/subscription";
import { fmtDayMonth, fmtTime } from "@/lib/format";

const BREADCRUMB = [{ label: "Configurações", href: PLAN_SECTION_HREF }, { label: "Pagamento" }];

const BACK = (
  <Link href={PLAN_SECTION_HREF} className={buttonClasses("primary")}>
    Voltar para Meu plano
  </Link>
);

function ResultCard({ icon, title, children, actions }: { icon?: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <PageContainer>
      <PageHeader breadcrumb={BREADCRUMB} title="Pagamento" />
      <Card className="w-full max-w-[880px] items-center py-12 text-center sm:py-12">
        {icon}
        <div className="flex max-w-[440px] flex-col gap-2" aria-live="polite">
          <h2 className="font-serif text-2xl font-medium tracking-tight text-text">{title}</h2>
          {children && <p className="type-body text-text-secondary">{children}</p>}
        </div>
        {actions && <div className="flex flex-wrap justify-center gap-2">{actions}</div>}
      </Card>
    </PageContainer>
  );
}

/**
 * Resultado do pagamento feito na própria tela: mostra o estado gravado no servidor, que confere no Mercado
 * Pago a cada leitura. `onRetry` volta ao formulário com um cartão novo. `inReview`: o Mercado Pago deixou a
 * diferença no cartão em análise.
 */
export function PaymentStatus({ inReview = false, onRetry }: { inReview?: boolean; onRetry: () => void }) {
  const subscription = useSubscription({ pollWhilePending: true });
  if (subscription.isPending) return <PageSkeleton />;
  const { pending, upgrade } = subscription;

  // Até a releitura chegar, a troca pode ainda não estar no cache.
  if (inReview && (upgrade || subscription.isFetching)) {
    return (
      <ResultCard
        icon={<Clock aria-hidden="true" className="size-12 text-primary" strokeWidth={1.5} />}
        title="Seu pagamento está em análise"
        actions={BACK}
      >
        A faixa muda sozinha quando o Mercado Pago aprovar o pagamento. Você pode sair desta tela.
      </ResultCard>
    );
  }

  const confirming = (
    <ResultCard
      icon={<LoaderCircle aria-hidden="true" className="size-12 text-primary motion-safe:animate-spin" strokeWidth={1.5} />}
      title="Confirmando seu pagamento"
    >
      Isso costuma levar poucos segundos.
    </ResultCard>
  );

  if ((pending?.state === "processando" || upgrade) && !subscription.timedOut) return confirming;
  if (upgrade) {
    const plan = getPlan(upgrade.planId);
    return (
      <ResultCard
        title="Ainda não recebemos a confirmação do pagamento"
        actions={
          <>
            {BACK}
            <Button variant="secondary" onClick={onRetry}>
              Tentar de novo
            </Button>
          </>
        }
      >
        Se o pagamento foi aprovado, a faixa {plan.name} vale assim que ele for confirmado. Se não, sua faixa não muda, e você pode tentar
        de novo até {fmtTime(upgrade.expiresAt)}.
      </ResultCard>
    );
  }
  if (pending?.state === "processando") {
    return (
      <ResultCard title="Seu pagamento ainda está em processamento" actions={BACK}>
        Você pode sair desta tela. Quando o pagamento for confirmado, a faixa muda sozinha em Meu plano.
      </ResultCard>
    );
  }
  if (pending?.state === "recusado") {
    return (
      <ResultCard
        icon={<CircleX aria-hidden="true" className="size-12 text-danger" strokeWidth={1.5} />}
        title="Pagamento recusado"
        actions={
          <>
            <Button variant="primary" onClick={onRetry}>
              Tentar com outro cartão
            </Button>
            <Link href={PLAN_SECTION_HREF} className={buttonClasses("secondary")}>
              Voltar para Meu plano
            </Link>
          </>
        }
      >
        O cartão não foi aprovado. Sua faixa não mudou.
      </ResultCard>
    );
  }
  if (subscription.status === "active" && subscription.overdueUntil) {
    return (
      <ResultCard title="Estamos aguardando a confirmação do pagamento" actions={BACK}>
        Cartão atualizado. Quando o Mercado Pago aprovar a cobrança, o aviso de atraso some em Meu plano. Até{" "}
        {fmtDayMonth(subscription.overdueUntil)}, nada muda na sua faixa.
      </ResultCard>
    );
  }
  if (subscription.status === "active") {
    const plan = getPlan(subscription.planId);
    return (
      <ResultCard
        icon={<CircleCheck aria-hidden="true" className="size-12 text-success" strokeWidth={1.5} />}
        title={`Você está na faixa ${plan.name}`}
        actions={
          <>
            {BACK}
            <Link href="/pacientes" className={buttonClasses("secondary")}>
              Ver pacientes
            </Link>
          </>
        }
      >
        {isUnlimited(plan) ? "Agora você pode ter quantos pacientes quiser." : `Agora você pode ter ${patientLimitLabel(plan)}.`}
        {subscription.nextChargeAt ? ` A próxima cobrança é em ${fmtDayMonth(subscription.nextChargeAt)}.` : ""}
      </ResultCard>
    );
  }
  // Logo depois de pagar, a releitura da assinatura ainda pode estar a caminho.
  if (subscription.isFetching) return confirming;
  return <ResultCard title="Não encontramos um pagamento em andamento" actions={BACK} />;
}
