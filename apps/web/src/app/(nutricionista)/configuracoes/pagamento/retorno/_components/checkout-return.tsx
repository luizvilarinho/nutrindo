"use client";

import { CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { PageSkeleton } from "@/components/ui/skeleton";
import { PLAN_SECTION_HREF, getPlan } from "@/lib/billing/plans";
import { useSubscription } from "@/lib/billing/subscription";
import { fmtDayMonth, fmtNumber, fmtTime } from "@/lib/format";

const BREADCRUMB = [{ label: "Configurações", href: PLAN_SECTION_HREF }, { label: "Pagamento" }];

const BACK = (
  <Link href={PLAN_SECTION_HREF} className={buttonClasses("primary")}>
    Voltar para Meu plano
  </Link>
);

function ReturnCard({ icon, title, children, actions }: { icon?: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) {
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

/** Retorno do checkout: mostra o estado gravado no servidor, que confere no Mercado Pago a cada leitura. */
export function CheckoutReturn() {
  const subscription = useSubscription({ pollWhilePending: true });
  if (subscription.isPending) return <PageSkeleton />;
  const { pending, upgrade } = subscription;

  if ((pending?.state === "processando" || upgrade) && !subscription.timedOut) {
    return (
      <ReturnCard
        icon={<LoaderCircle aria-hidden="true" className="size-12 text-primary motion-safe:animate-spin" strokeWidth={1.5} />}
        title="Confirmando seu pagamento"
      >
        O Mercado Pago está processando. Isso costuma levar poucos segundos.
      </ReturnCard>
    );
  }
  if (upgrade) {
    const plan = getPlan(upgrade.planId);
    return (
      <ReturnCard
        title="Ainda não recebemos a confirmação do pagamento"
        actions={
          <>
            {BACK}
            <Link href={`/configuracoes/pagamento/${plan.id}`} className={buttonClasses("secondary")}>
              Tentar de novo
            </Link>
          </>
        }
      >
        Se você pagou a diferença, a faixa {plan.name} vale assim que o Mercado Pago confirmar. Se o pagamento não foi concluído, sua faixa
        não muda, e você pode tentar de novo até {fmtTime(upgrade.expiresAt)}.
      </ReturnCard>
    );
  }
  if (pending?.state === "processando") {
    return (
      <ReturnCard title="Seu pagamento ainda está em processamento" actions={BACK}>
        Você pode sair desta tela. Quando o Mercado Pago confirmar, a faixa muda sozinha em Meu plano. Se você não concluiu o pagamento,
        sua faixa não muda.
      </ReturnCard>
    );
  }
  if (pending?.state === "recusado") {
    return (
      <ReturnCard
        icon={<CircleX aria-hidden="true" className="size-12 text-danger" strokeWidth={1.5} />}
        title="Pagamento recusado"
        actions={
          <>
            <Link href={`/configuracoes/pagamento/${pending.planId}`} className={buttonClasses("primary")}>
              Tentar de novo
            </Link>
            <Link href={PLAN_SECTION_HREF} className={buttonClasses("secondary")}>
              Voltar para Meu plano
            </Link>
          </>
        }
      >
        O Mercado Pago não aprovou a cobrança no cartão. Sua faixa não mudou.
      </ReturnCard>
    );
  }
  if (subscription.status === "active" && subscription.overdueUntil) {
    return (
      <ReturnCard title="Estamos aguardando a confirmação do pagamento" actions={BACK}>
        Quando o Mercado Pago aprovar a cobrança, o aviso de atraso some em Meu plano. Até {fmtDayMonth(subscription.overdueUntil)}, nada
        muda na sua faixa.
      </ReturnCard>
    );
  }
  if (subscription.status === "active") {
    const plan = getPlan(subscription.planId);
    return (
      <ReturnCard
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
        Agora você pode ter até {fmtNumber(plan.maxPatients)} pacientes.
        {subscription.nextChargeAt ? ` A próxima cobrança é em ${fmtDayMonth(subscription.nextChargeAt)}.` : ""}
      </ReturnCard>
    );
  }
  return <ReturnCard title="Não encontramos um pagamento em andamento" actions={BACK} />;
}
