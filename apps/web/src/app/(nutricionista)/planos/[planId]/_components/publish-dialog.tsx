"use client";

import { Check, Copy, FileText, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useCreateInvite } from "@/lib/api/invites";
import { usePlanList } from "@/lib/api/plans";
import { firstName, fmtDateShort, fmtKcal } from "@/lib/format";
import { accessStatus, type Food, type Patient, type Plan, publishChecks, resolveMeals, validateForPublish } from "@nutrindo/core";
import { inviteShareText, planShareText, whatsappUrl } from "@/lib/whatsapp";
import { isEmptyMeal } from "../_lib/plan-view";
import { planShare, type PlanShare } from "../_lib/share";
import { useBuilder } from "./builder-context";

type Props = { open: boolean; onClose: () => void; plan: Plan; patient: Patient | null };

export function PublishDialog(props: Props) {
  return props.open ? <PublishFlow {...props} /> : null;
}

/** Frase sobre o acesso do paciente, quando ele ainda não consegue ver o plano. */
function accessNote(patient: Patient): string | null {
  const name = firstName(patient.name);
  const pron = patient.sex === "F" ? "Ela" : patient.sex === "M" ? "Ele" : "O paciente";
  switch (accessStatus(patient)) {
    case "convite-pendente":
      return `${name} ainda não aceitou o convite. ${pron} verá o plano ao entrar.`;
    case "convite-expirado":
      return `O convite de ${name} expirou. Depois de publicar, gere um novo convite para que ${pron.toLowerCase()} veja o plano.`;
    case "sem-convite":
      return `${name} ainda não tem acesso ao Nutrindo. Depois de publicar, envie o convite.`;
    case "inativo":
      return `${name} está com o cadastro inativo e não vê o plano.`;
    default:
      return null;
  }
}

/** Frase do passo "Plano publicado" quando o paciente ainda não tem acesso. */
function publishedNote(patient: Patient, share: PlanShare): string | null {
  const name = firstName(patient.name);
  const pron = patient.sex === "F" ? "ela" : patient.sex === "M" ? "ele" : "o paciente";
  if (share.kind === "convite") return `${name} ainda não aceitou o convite. Envie o link do convite: ao entrar, ${pron} verá o plano.`;
  if (share.kind === "gerar-convite") {
    return `${share.expired ? `O convite de ${name} expirou.` : `${name} ainda não tem acesso ao Nutrindo.`} Gere um convite e envie: ao entrar, ${pron} verá o plano.`;
  }
  if (share.kind === "inativo") return accessNote(patient);
  return null;
}

/** Bloqueio → refeição que o causa (mesma regra do core, refeição por refeição), para o atalho até ela. */
function blockingMeals(foods: Map<string, Food>, plan: Plan): Map<string, string> {
  const byError = new Map<string, string>();
  for (const meal of plan.meals) {
    for (const error of validateForPublish(foods, { meals: [meal] }).errors) {
      if (!byError.has(error)) byError.set(error, meal.id);
    }
  }
  return byError;
}

/** Depois que o diálogo fecha (e devolve o foco ao botão Publicar): rola até a refeição e foca a busca de alimento dela. */
function goToMeal(mealId: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const section = document.getElementById(`meal-${mealId}`);
      section?.scrollIntoView({ behavior: "smooth", block: "start" });
      section?.querySelector<HTMLElement>('input[role="combobox"]')?.focus({ preventScroll: true });
    }),
  );
}

function PublishFlow({ onClose, plan, patient }: Props) {
  const { foods, nutritionistName, publish: publishDraft, remove } = useBuilder();
  const toast = useToast();
  const createInvite = useCreateInvite();
  const planList = usePlanList(patient?.id ?? null);
  const [step, setStep] = useState<"conferir" | "publicado">("conferir");
  const [copied, setCopied] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [publishing, setPublishing] = useState(false);

  // Conferência com os dados do construtor; o servidor confere de novo ao publicar.
  const check = step === "conferir" ? publishChecks(foods, plan) : { errors: [], warnings: [] };
  const blocking = [...check.errors, ...errors.filter((e) => !check.errors.includes(e))];
  const mealOf = blocking.length > 0 ? blockingMeals(foods, plan) : new Map<string, string>();
  const emptyMeals = step === "conferir" ? plan.meals.filter(isEmptyMeal) : [];
  const resolved = resolveMeals(foods, plan.meals);
  const previous = planList.data?.current ?? null;
  const note = patient ? accessNote(patient) : null;
  const share = patient ? planShare(patient, nutritionistName) : null;
  const shareNote = patient && share ? publishedNote(patient, share) : null;

  async function publish() {
    if (publishing) return;
    setPublishing(true);
    const result = await publishDraft();
    setPublishing(false);
    if (!result) return;
    if (result.ok) setStep("publicado");
    else setErrors(result.errors);
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  /** Gera o convite e abre o WhatsApp com o link (o diálogo passa a mostrar o convite pendente). */
  function inviteAndSend() {
    if (!patient || createInvite.isPending) return;
    // A aba abre já no clique (senão o navegador bloqueia) e recebe o endereço quando o convite existir.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    createInvite.mutate(
      { patientId: patient.id, channel: "link" },
      {
        onSuccess: ({ token }) => {
          const url = whatsappUrl(patient.phone, inviteShareText(patient, nutritionistName, token));
          if (tab) tab.location.href = url;
          else window.open(url, "_blank", "noopener,noreferrer");
        },
        onError: () => {
          tab?.close();
          toast("Não foi possível gerar o convite. Tente de novo.", "info");
        },
      },
    );
  }

  const goalKcal = plan.goal?.kcal ?? null;
  const hasPhone = Boolean(patient?.phone);
  // Texto e link a enviar; null quando ainda não há o que enviar (gerar convite ou paciente inativo).
  const message =
    share === null
      ? { text: planShareText({ name: "" }, nutritionistName), link: `${window.location.origin}/p/plano` }
      : share.kind === "plano" || share.kind === "convite"
        ? share
        : null;
  const isInvite = share?.kind === "convite";
  const publishedDescription =
    step !== "publicado" || !patient || !share
      ? undefined
      : share.kind === "plano"
        ? `${firstName(patient.name)} já pode ver "${plan.title}" no Nutrindo.`
        : share.kind === "inativo"
          ? `"${plan.title}" foi publicado.`
          : `"${plan.title}" foi publicado. ${firstName(patient.name)} verá o plano ao aceitar o convite.`;
  // Um único <Dialog> nos dois passos: trocar de diálogo fecharia o modal.
  return (
    <Dialog
      open
      onClose={onClose}
      title={step === "publicado" ? "Plano publicado" : "Publicar plano"}
      description={publishedDescription}
      footer={
        step === "conferir" ? (
          <>
            <Button onClick={onClose}>Cancelar</Button>
            <Button variant="primary" disabled={blocking.length > 0 || publishing} onClick={() => void publish()}>
              {publishing ? "Publicando…" : "Publicar plano"}
            </Button>
          </>
        ) : undefined
      }
    >
      {step === "publicado" ? (
        <>
          {shareNote && <Alert tone="info">{shareNote}</Alert>}
          <div className="flex flex-col gap-2">
            {message ? (
              <a href={whatsappUrl(patient?.phone ?? null, message.text)} target="_blank" rel="noopener noreferrer" className={buttonClasses("primary")}>
                <MessageCircle aria-hidden="true" className="size-4" />
                {isInvite ? "Enviar convite pelo WhatsApp" : "Enviar pelo WhatsApp"}
              </a>
            ) : (
              share?.kind === "gerar-convite" && (
                <Button variant="primary" onClick={inviteAndSend} disabled={createInvite.isPending}>
                  <MessageCircle aria-hidden="true" className="size-4" />
                  Gerar convite e enviar pelo WhatsApp
                </Button>
              )
            )}
            {share?.kind !== "inativo" && !hasPhone && (
              <p className="type-body-sm text-text-tertiary">Sem telefone cadastrado. Escolha o contato no WhatsApp.</p>
            )}
            {message && (
              <Button onClick={() => copyLink(message.link)}>
                {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
                {copied ? "Link copiado" : isInvite ? "Copiar link do convite" : "Copiar link"}
              </Button>
            )}
            <span aria-live="polite" className="sr-only">
              {copied ? "Link copiado" : ""}
            </span>
            <Link href={`/planos/${plan.id}/pdf`} className={buttonClasses("secondary")}>
              <FileText aria-hidden="true" className="size-4" />
              Abrir PDF
            </Link>
            {patient && (
              <Link href={`/pacientes/${patient.id}`} className={buttonClasses("ghost")}>
                Voltar ao paciente
              </Link>
            )}
          </div>
          <p className="type-body-sm text-text-tertiary">A confirmação de leitura aparece na página do paciente e na aba Planos.</p>
        </>
      ) : (
        <>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 type-body-sm">
            <dt className="text-text-tertiary">Paciente</dt>
            <dd className="min-w-0 break-words text-text">{patient?.name ?? "—"}</dd>
            <dt className="text-text-tertiary">Plano</dt>
            <dd className="min-w-0 break-words text-text">{plan.title}</dd>
            <dt className="text-text-tertiary">Refeições</dt>
            <dd className="tabular-nums text-text">{plan.meals.length}</dd>
            <dt className="text-text-tertiary">Energia</dt>
            <dd className="tabular-nums text-text">
              {fmtKcal(resolved.totals.totals.kcal)}
              {resolved.totals.missing.kcal.length > 0 && " (parcial)"}
              {goalKcal != null ? ` · meta ${fmtKcal(goalKcal)}` : " · sem meta definida"}
            </dd>
          </dl>

          {blocking.length > 0 && (
            <Alert tone="danger" title="Antes de publicar, resolva:">
              <ul className="list-disc pl-4">
                {blocking.map((e) => {
                  const mealId = mealOf.get(e);
                  return (
                    <li key={e}>
                      {mealId ? (
                        <button
                          type="button"
                          className="text-left underline underline-offset-4 hover:no-underline"
                          onClick={() => {
                            onClose();
                            goToMeal(mealId);
                          }}
                        >
                          {e}
                        </button>
                      ) : (
                        e
                      )}
                    </li>
                  );
                })}
              </ul>
              {emptyMeals.length > 0 && (
                <Button
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    const ids = new Set(emptyMeals.map((m) => m.id));
                    remove(
                      (p) => ({ ...p, meals: p.meals.filter((m) => !ids.has(m.id)) }),
                      ids.size === 1 ? "Refeição vazia removida." : `${ids.size} refeições vazias removidas.`,
                    );
                  }}
                >
                  {emptyMeals.length === 1 ? "Remover refeição vazia" : "Remover refeições vazias"}
                </Button>
              )}
            </Alert>
          )}
          {check.warnings.length > 0 && (
            <Alert tone="warning" title="Avisos (não impedem a publicação)">
              <ul className="list-disc pl-4">
                {check.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </Alert>
          )}

          <ul className="flex list-disc flex-col gap-2 pl-6 type-body-sm text-text-secondary">
            {previous && previous.publishedAt && <li>O plano publicado em {fmtDateShort(previous.publishedAt)} vai para o histórico.</li>}
            <li>Os alimentos, quantidades e valores nutricionais ficam guardados como estão agora.</li>
            {note && <li>{note}</li>}
            {patient && !note && <li>{firstName(patient.name)} passa a ver este plano no Nutrindo assim que você publicar.</li>}
          </ul>
          {blocking.length > 0 && <p className="type-body-sm text-text-tertiary">O botão Publicar fica disponível depois de resolver os itens acima.</p>}
        </>
      )}
    </Dialog>
  );
}
