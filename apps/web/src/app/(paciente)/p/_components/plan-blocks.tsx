import { LogOut, UserPlus } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { MacroLabel } from "@/components/domain/macro-label";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useSignOut, useViewer } from "@/lib/api/viewer";
import { fmtGrams, fmtKcal } from "@/lib/format";
import type { NutrientSum } from "@nutrindo/core";

/** Conteúdo da área do paciente enquanto os dados carregam. */
export function PatientPageSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only">Carregando</span>
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-10 w-56" />
      <Skeleton className="h-40 rounded-md" />
      <Skeleton className="h-64 rounded-md" />
    </div>
  );
}

/**
 * Conta de paciente ainda sem nutricionista (cadastro próprio, sem convite aceito).
 * `withActions`: só em Hoje; em Plano e Progresso o estado aparece sem repetir as ações ("Sair" ou "Cadastrar-me como paciente").
 * Nutricionista sem vínculo: explica o convite e como se cadastrar como paciente no próprio painel.
 */
export function NoLinkState({ withActions = false }: { withActions?: boolean }) {
  const signOut = useSignOut();
  const viewer = useViewer().data;
  const [leaving, setLeaving] = useState(false);
  if (viewer?.areas.includes("nutritionist")) {
    return (
      <EmptyState
        title="Você ainda não tem um plano"
        description={
          <>
            Quem acompanha você envia o convite para <span className="font-medium text-text [overflow-wrap:anywhere]">{viewer.email}</span>; ao aceitar, seu
            plano aparece aqui. Para ser seu próprio paciente, cadastre-se como paciente no seu painel com este e-mail e aceite o convite.
          </>
        }
        actions={
          withActions && (
            <Link href="/pacientes/novo" className={buttonClasses("secondary")}>
              <UserPlus aria-hidden="true" className="size-4" />
              Cadastrar-me como paciente
            </Link>
          )
        }
      />
    );
  }
  return (
    <EmptyState
      title="Você ainda não tem um plano"
      description="Peça ao seu nutricionista o link do convite. Ele chega por e-mail ou WhatsApp; ao abrir, seu plano aparece aqui."
      actions={
        withActions && (
          <Button
            variant="secondary"
            disabled={leaving}
            onClick={() => {
              setLeaving(true);
              void signOut();
            }}
          >
            <LogOut aria-hidden="true" className="size-4" />
            {leaving ? "Saindo…" : "Sair"}
          </Button>
        )
      }
    />
  );
}

/** Estado sem plano publicado (Hoje, Plano completo e Progresso). */
export function NoPlanState({ nutritionistFirstName, hadPlan }: { nutritionistFirstName: string; hadPlan: boolean }) {
  if (hadPlan) {
    return (
      <EmptyState
        title="Você está sem plano no momento"
        description={`Seu plano anterior foi encerrado. Quando ${nutritionistFirstName} publicar outro, ele aparece aqui. Seus registros continuam guardados.`}
      />
    );
  }
  return (
    <EmptyState
      title="Seu plano ainda está sendo preparado"
      description={`Quando ${nutritionistFirstName} publicar, ele aparece aqui.`}
    />
  );
}

/** Orientação de suplementação do plano; some quando vazia. */
export function SupplementsCard({ text }: { text: string | undefined }) {
  const titleId = useId();
  if (!text?.trim()) return null;
  return (
    <Card aria-labelledby={titleId}>
      <h2 id={titleId} className="type-h4">
        Suplementação
      </h2>
      <p className="type-body-lg break-words whitespace-pre-line text-text">{text}</p>
    </Card>
  );
}

/** Orientações gerais do plano, como recado do nutricionista. */
export function NutritionistNote({ nutritionistName, firstName, text }: { nutritionistName: string; firstName: string; text: string }) {
  const titleId = useId();
  if (!text.trim()) return null;
  return (
    <section aria-labelledby={titleId} className="rounded-md border border-peach-200 bg-accent-subtle p-4 sm:p-6">
      <div className="flex items-start gap-4">
        <Avatar name={nutritionistName} tone="green" />
        <div className="flex min-w-0 flex-col gap-2">
          <h2 id={titleId} className="type-h4">
            Recado de {firstName}
          </h2>
          <p className="type-body-lg break-words whitespace-pre-line text-text">{text}</p>
        </div>
      </div>
    </section>
  );
}

const MACROS = [
  { key: "proteinG", label: "Proteína" },
  { key: "carbsG", label: "Carboidrato" },
  { key: "fatG", label: "Gordura" },
] as const;

/** Estimativa do dia: kcal e os três macros, em linguagem simples. */
export function PlanEstimate({ title, sum }: { title: string; sum: NutrientSum }) {
  const titleId = useId();
  const partial = (["kcal", "proteinG", "carbsG", "fatG"] as const).some((k) => sum.missing[k].length > 0);
  return (
    <Card aria-labelledby={titleId}>
      <div className="flex flex-col gap-2">
        <h2 id={titleId} className="type-body-sm font-medium text-text">
          {title}
        </h2>
        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <span className="mr-2 font-semibold text-text">{fmtKcal(sum.totals.kcal)}</span>
          {MACROS.map((m) => (
            <MacroLabel key={m.key} macro={m.key} size="md">
              {m.label} {fmtGrams(sum.totals[m.key], 0)}
            </MacroLabel>
          ))}
        </div>
        <p className="type-caption text-text-tertiary">
          Valores aproximados, calculados a partir do seu plano.
          {partial && " Alguns alimentos estão sem informação completa, então o valor real pode ser um pouco maior."}
        </p>
      </div>
    </Card>
  );
}
