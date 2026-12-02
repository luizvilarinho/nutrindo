"use client";

import Link from "next/link";
import { fmtNumber, plural } from "@/lib/format";
import { usePlanLimit } from "@/lib/billing/limit";
import { PLAN_SECTION_HREF } from "@/lib/billing/plans";
import { Alert } from "../ui/alert";
import { buttonClasses } from "../ui/button";
import { EmptyState } from "../ui/empty-state";

function PlansLink() {
  return (
    <Link href={PLAN_SECTION_HREF} className={buttonClasses("secondary", "sm")}>
      Ver planos
    </Link>
  );
}

/**
 * Aviso de limite de pacientes da faixa. Sem `adding`, aparece quando o limite está próximo ou atingido.
 * Com `adding` (importação), avisa quando a quantidade não cabe no que resta.
 */
export function PlanLimitNotice({ adding, className }: { adding?: number; className?: string }) {
  const { plan, count, remaining, level } = usePlanLimit();
  const max = fmtNumber(plan.maxPatients);

  if (adding !== undefined && adding > remaining) {
    return (
      <Alert tone="warning" title="O arquivo não cabe na sua faixa" action={<PlansLink />} className={className}>
        São {plural(adding, "paciente", "pacientes")} para importar, mas a faixa {plan.name} vai até {max} e{" "}
        {remaining === 0 ? "não cabe mais nenhum" : `só ${remaining === 1 ? "cabe mais 1" : `cabem mais ${fmtNumber(remaining)}`}`}. Mude de
        faixa ou reduza o arquivo.
      </Alert>
    );
  }
  if (level === "atingido") {
    return (
      <Alert tone="warning" title="Limite de pacientes atingido" action={<PlansLink />} className={className}>
        Você tem {fmtNumber(count)} de {max} pacientes da faixa {plan.name}. Para cadastrar mais, mude de faixa ou desative pacientes que não
        atende mais.
      </Alert>
    );
  }
  if (level === "perto") {
    return (
      <Alert tone="warning" title="Você está perto do limite de pacientes" action={<PlansLink />} className={className}>
        {remaining === 1 ? "Cabe mais 1 paciente" : `Cabem mais ${fmtNumber(remaining)} pacientes`} na faixa {plan.name} ({fmtNumber(count)} de{" "}
        {max}).
      </Alert>
    );
  }
  return null;
}

/** `true` quando a faixa não comporta mais nenhum paciente. */
export function usePatientLimitReached(): boolean {
  return usePlanLimit().level === "atingido";
}

/** Ocupa o lugar do formulário de cadastro quando o limite da faixa foi atingido. */
export function PlanLimitReached() {
  const { plan, count } = usePlanLimit();
  return (
    <EmptyState
      title="Você chegou ao limite da sua faixa"
      description={`A faixa ${plan.name} vai até ${fmtNumber(plan.maxPatients)} pacientes e você tem ${fmtNumber(count)}. Mude de faixa para cadastrar mais, ou desative pacientes que não atende mais. Os pacientes que você já tem continuam como estão.`}
      actions={
        <>
          <Link href={PLAN_SECTION_HREF} className={buttonClasses("primary")}>
            Ver planos
          </Link>
          <Link href="/pacientes" className={buttonClasses("secondary")}>
            Voltar para pacientes
          </Link>
        </>
      }
    />
  );
}
