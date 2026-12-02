"use client";

import { Check, Copy, FileText, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { firstName, fmtDateShort, fmtKcal } from "@/lib/format";
import { publishPlan, sendInvite } from "@/lib/mock/actions";
import { accessStatus, planSummary, resolvePlan } from "@/lib/mock/selectors";
import { useDb } from "@/lib/mock/store";
import type { Patient, Plan } from "@/lib/mock/types";
import { inviteShareText, planShareText, whatsappUrl } from "@/lib/whatsapp";
import { publishChecks } from "../_lib/publish-checks";
import { planShare, type PlanShare } from "../_lib/share";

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

function PublishFlow({ onClose, plan, patient }: Props) {
  const db = useDb();
  const [step, setStep] = useState<"conferir" | "publicado">("conferir");
  const [copied, setCopied] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const check = step === "conferir" ? publishChecks(db, plan.id) : { errors: [], warnings: [] };
  const blocking = [...check.errors, ...errors.filter((e) => !check.errors.includes(e))];
  const resolved = resolvePlan(db, plan);
  const previous = patient ? planSummary(db, patient.id).current : null;
  const note = patient ? accessNote(patient) : null;
  const share = patient ? planShare(patient, db.nutritionist.name) : null;
  const shareNote = patient && share ? publishedNote(patient, share) : null;

  function publish() {
    const result = publishPlan(plan.id);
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
    if (!patient) return;
    const token = sendInvite(patient.id, "link");
    window.open(whatsappUrl(patient.phone, inviteShareText(patient, db.nutritionist.name, token)), "_blank", "noopener,noreferrer");
  }

  const goalKcal = plan.goal?.kcal ?? null;
  const hasPhone = Boolean(patient?.phone);
  // Texto e link a enviar; null quando ainda não há o que enviar (gerar convite ou paciente inativo).
  const message =
    share === null
      ? { text: planShareText({ name: "" }, db.nutritionist.name), link: `${window.location.origin}/p/plano` }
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
            <Button variant="primary" disabled={blocking.length > 0} onClick={publish}>
              Publicar plano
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
                <Button variant="primary" onClick={inviteAndSend}>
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
                {blocking.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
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
          </ul>
          {blocking.length > 0 && <p className="type-body-sm text-text-tertiary">O botão Publicar fica disponível depois de resolver os itens acima.</p>}
        </>
      )}
    </Dialog>
  );
}
