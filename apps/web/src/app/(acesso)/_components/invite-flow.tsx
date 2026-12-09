"use client";

import { ChevronLeft, CircleCheck, Clock, LoaderCircle, MailQuestion, MessageCircle, ShieldOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { TermText } from "@/components/domain/term-text";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Field, Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/api/errors";
import { useAcceptInvite, useInvitePreview } from "@/lib/api/invites";
import { useSignOut, useViewer } from "@/lib/api/viewer";
import { rememberNext } from "@/lib/auth/next-path";
import { firstName, fmtDateFull, fmtPhone, fmtTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { crnLabel, lgpdSummary, TCLE_ITEMS, TERM_TITLES, TERMS_VERSION_LABEL } from "@/lib/terms";
import { whatsappUrl } from "@/lib/whatsapp";
import { TERMS_VERSION, type ConsentKind, type InvitePreview, type Nutritionist } from "@nutrindo/core";
import { AuthSkeleton } from "./auth-skeleton";
import { ConsentCheckbox } from "./consent-checkbox";
import { focusFirstError, newPasswordSchema, validate } from "./form-utils";
import { StepIndicator } from "./step-indicator";

const TITLE = "type-h2 outline-none [overflow-wrap:anywhere]";

/** Estados finais sem fluxo (convite inexistente, expirado, revogado, já aceito). */
function StatusView({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action: ReactNode }) {
  return (
    <>
      <span className="grid size-12 place-items-center rounded-md bg-peach-50 text-peach-700">{icon}</span>
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">{title}</h1>
        <p className="type-body text-text-secondary">{text}</p>
      </div>
      {action}
    </>
  );
}

const ENTER_LINK = (
  <Link href="/entrar" className={buttonClasses("secondary")}>
    Já tenho acesso, entrar
  </Link>
);

/** Para onde a entrada e o cadastro voltam depois de confirmar a conta. */
function invitePath(token: string): string {
  return `/convite/${encodeURIComponent(token)}`;
}

/**
 * Aceite do convite. Sem sessão: mostra o convite e leva para criar conta ou entrar (voltando aqui).
 * Com sessão: confirma a pessoa, consentimento LGPD e, no atendimento a distância, o TCLE.
 */
export function InviteFlow({ token }: { token: string }) {
  const preview = useInvitePreview(token);
  const viewer = useViewer({ handlesAuth: true });
  const signOut = useSignOut();
  const [completed, setCompleted] = useState<{ kind: "done"; consents: ConsentKind[]; at: string } | { kind: "opening" } | null>(null);

  if (completed?.kind === "done") return <InviteDone firstName={preview.data?.patientFirstName ?? ""} consents={completed.consents} at={completed.at} />;
  if (completed?.kind === "opening") return <OpeningPlan />;

  if (preview.isPending || viewer.isPending) return <AuthSkeleton />;
  if (preview.isError) return <ErrorState compact onRetry={() => preview.refetch()} />;

  const p = preview.data;
  const next = invitePath(token);

  if (p.state === "invalido") {
    return (
      <StatusView
        icon={<MailQuestion aria-hidden="true" className="size-6" strokeWidth={1.5} />}
        title="Não encontramos este convite"
        text="O link pode estar incompleto. Abra de novo o link que você recebeu ou peça outro a quem acompanha você."
        action={ENTER_LINK}
      />
    );
  }

  if (p.state === "revogado") {
    return (
      <StatusView
        icon={<ShieldOff aria-hidden="true" className="size-6" strokeWidth={1.5} />}
        title="Este convite não está mais disponível"
        text="Fale com quem acompanha você para receber um novo."
        action={ENTER_LINK}
      />
    );
  }

  if (p.state === "expirado") {
    return (
      <StatusView
        icon={<Clock aria-hidden="true" className="size-6" strokeWidth={1.5} />}
        title="Este convite expirou"
        text="Por segurança, os convites valem por tempo limitado. Peça um novo convite a quem acompanha você."
        action={ENTER_LINK}
      />
    );
  }

  const me = viewer.data ?? null;
  // Vínculo da conta logada que ainda usa este convite para completar o aceite (termos que faltam).
  const link = me?.patientLinks.find((l) => l.inviteToken === token) ?? null;
  const missing = link?.missingConsents ?? [];

  if (p.state === "aceito" && !(link && missing.length > 0)) {
    const mine = me !== null && !p.wrongAccount;
    return (
      <StatusView
        icon={<CircleCheck aria-hidden="true" className="size-6" strokeWidth={1.5} />}
        title={mine || !me ? "Seu acesso já está ativo" : "Este convite já foi aceito"}
        text={mine ? "Você já aceitou este convite." : me ? "Ele foi aceito por outra conta." : "Você já aceitou este convite. Entre com o seu e-mail."}
        action={
          <Link href={mine ? "/p/hoje" : "/entrar"} className={buttonClasses("primary")}>
            {mine ? "Abrir meu plano" : "Entrar"}
          </Link>
        }
      />
    );
  }

  if (!me) return <InviteWelcome preview={p} next={next} />;

  if (p.wrongAccount) {
    return (
      <>
        <h1 className="type-h2">Convite do Nutrindo</h1>
        <Alert tone="warning">
          {p.maskedEmail
            ? `Este convite foi enviado para ${p.maskedEmail}. Você entrou com outro e-mail.`
            : "Este convite é de outra conta. Você entrou com outro e-mail."}
        </Alert>
        <Button variant="primary" onClick={() => void signOut(`/entrar?next=${encodeURIComponent(next)}`)}>
          Sair e entrar com outro e-mail
        </Button>
      </>
    );
  }

  // Aceito pela própria conta e faltando só o TCLE (atendimento a distância marcado depois).
  const tcleOnly = p.state === "aceito" && missing.length === 1 && missing[0] === "tcle";

  return (
    <InviteSteps
      token={token}
      preview={p}
      accountEmail={me.email}
      tcleOnly={tcleOnly}
      onComplete={(consents) => setCompleted(tcleOnly ? { kind: "opening" } : { kind: "done", consents, at: new Date().toISOString() })}
    />
  );
}

/** Sem sessão: quem convidou, para quem é e os caminhos para criar a conta ou entrar. */
function InviteWelcome({ preview, next }: { preview: InvitePreview; next: string }) {
  const n = preview.nutritionist;
  const query = `?next=${encodeURIComponent(next)}`;
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className={TITLE}>Olá, {preview.patientFirstName}</h1>
        <p className="type-body text-text-secondary">
          {n.name}, nutricionista ({crnLabel(n)}), convidou você para acompanhar seu plano alimentar no Nutrindo.
        </p>
      </div>
      <div className="flex flex-col gap-2 rounded-sm bg-surface-muted p-4">
        <p className="type-overline text-text-tertiary">Este convite é para</p>
        <p className="font-medium [overflow-wrap:anywhere]">{preview.patientFirstName}</p>
        {preview.maskedEmail && <p className="type-body-sm text-text-secondary [overflow-wrap:anywhere]">{preview.maskedEmail}</p>}
      </div>
      <p className="type-body-sm text-text-secondary">
        {preview.emailRequired && preview.maskedEmail
          ? `Para aceitar, crie a conta ou entre com o e-mail ${preview.maskedEmail}.`
          : "Para aceitar, crie a sua conta ou entre com o e-mail que você já usa no Nutrindo."}
      </p>
      <div className="flex flex-col gap-2">
        <Link href={`/cadastro${query}&papel=paciente`} onClick={() => rememberNext(next)} className={buttonClasses("primary")}>
          Criar conta
        </Link>
        <Link href={`/entrar${query}`} onClick={() => rememberNext(next)} className={buttonClasses("secondary")}>
          Já tenho conta
        </Link>
      </div>
    </>
  );
}

type StepsProps = {
  token: string;
  preview: InvitePreview;
  /** E-mail da conta logada (vira o e-mail do paciente quando o cadastro não tem). */
  accountEmail: string;
  /** Convite já aceito e o TCLE pendente (atendimento a distância marcado depois). */
  tcleOnly: boolean;
  onComplete: (consents: ConsentKind[]) => void;
};

function InviteSteps({ token, preview, accountEmail, tcleOnly, onComplete }: StepsProps) {
  const router = useRouter();
  const accept = useAcceptInvite();
  const nutritionist = preview.nutritionist;
  const remote = preview.remoteCare;
  const total = remote ? 3 : 2;
  const [step, setStep] = useState(tcleOnly ? 3 : 1);
  const [notMe, setNotMe] = useState(false);
  const [presencial, setPresencial] = useState(false);
  const [lgpd, setLgpd] = useState(false);
  const [tcle, setTcle] = useState(false);
  const [lgpdError, setLgpdError] = useState(false);
  const [tcleError, setTcleError] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);

  // O título do passo recebe o foco ao trocar de passo (leitor de tela).
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    titleRef.current?.focus();
  }, [step, notMe, presencial]);

  const nutriName = nutritionist.name;
  const patientFirst = preview.patientFirstName;
  const submitting = accept.isPending;

  const finish = () => {
    if (accept.isPending) return;
    const consents: ConsentKind[] = tcleOnly ? ["tcle"] : remote ? ["lgpd", "tcle"] : ["lgpd"];
    accept.mutate(
      { token, termsVersion: TERMS_VERSION, acceptTcle: remote },
      {
        onSuccess: () => {
          onComplete(consents);
          if (tcleOnly) router.push("/p/hoje");
        },
      },
    );
  };

  const submitLgpd = () => {
    if (!lgpd) {
      setLgpdError(true);
      focusFirstError({ lgpd: "erro" }, ["lgpd"], "convite");
      return;
    }
    if (remote) setStep(3);
    else finish();
  };

  const submitTcle = () => {
    if (!tcle) {
      setTcleError(true);
      focusFirstError({ tcle: "erro" }, ["tcle"], "convite");
      return;
    }
    finish();
  };

  const errorAlert = accept.isError && (
    <Alert
      tone="danger"
      action={
        <Button size="sm" variant="secondary" onClick={finish}>
          Tentar de novo
        </Button>
      }
    >
      {errorMessage(accept.error, "Não foi possível registrar seu aceite. Verifique a conexão e tente de novo.")}
    </Alert>
  );

  const back = (to: number) => (
    <Button variant="ghost" size="sm" onClick={() => setStep(to)} className="-ml-2 self-start">
      <ChevronLeft aria-hidden="true" className="size-4" />
      Voltar
    </Button>
  );

  if (step === 1) {
    if (notMe) {
      return (
        <>
          <h1 ref={titleRef} tabIndex={-1} className={TITLE}>
            Este convite não é para você?
          </h1>
          <p className="type-body text-text-secondary">Este convite foi enviado para outra pessoa. Feche esta página e avise quem enviou o link.</p>
          <Button variant="secondary" onClick={() => setNotMe(false)}>
            Fechar
          </Button>
        </>
      );
    }
    const terms = remote ? "2 termos. Leva cerca de 2 minutos." : "1 termo. Leva cerca de 1 minuto.";
    return (
      <>
        <StepIndicator step={1} total={total} />
        <div className="flex flex-col gap-2">
          <h1 ref={titleRef} tabIndex={-1} className={TITLE}>
            Olá, {patientFirst}
          </h1>
          <p className="type-body text-text-secondary">
            {nutriName}, nutricionista ({crnLabel(nutritionist)}), convidou você para acompanhar seu plano alimentar no Nutrindo.
          </p>
        </div>
        <div className="flex flex-col gap-2 rounded-sm bg-surface-muted p-4">
          <p className="type-overline text-text-tertiary">Este convite é para</p>
          <p className="font-medium [overflow-wrap:anywhere]">{patientFirst}</p>
          <p className="type-body-sm text-text-secondary [overflow-wrap:anywhere]">{preview.maskedEmail ?? accountEmail}</p>
        </div>
        {!preview.emailRequired && (
          <p className="type-body-sm text-text-secondary">
            Você vai entrar no Nutrindo com <span className="font-medium text-text [overflow-wrap:anywhere]">{accountEmail}</span>.
          </p>
        )}
        <div className="flex flex-col gap-2">
          <p className="type-body font-semibold">O que você vai fazer aqui</p>
          <ul className="flex list-disc flex-col gap-2 pl-6 type-body text-text-secondary">
            <li>Ver seu plano no celular</li>
            <li>Marcar como foram suas refeições</li>
            <li>Acompanhar seu progresso</li>
          </ul>
        </div>
        <p className="type-body-sm text-text-secondary">Antes de começar, você vai ler e aceitar {terms}</p>
        <div className="flex flex-col gap-2">
          <Button variant="primary" onClick={() => setStep(2)}>
            Sou eu, continuar
          </Button>
          <Button variant="ghost" onClick={() => setNotMe(true)}>
            Não é você?
          </Button>
        </div>
      </>
    );
  }

  if (step === 2) {
    return (
      <>
        {back(1)}
        <StepIndicator step={2} total={total} />
        {errorAlert}
        <div className="flex flex-col gap-2">
          <h1 ref={titleRef} tabIndex={-1} className={TITLE}>
            Seus dados de saúde
          </h1>
          <p className="type-body text-text-secondary">
            Para {nutriName} acompanhar você pelo Nutrindo, precisamos da sua autorização para guardar e usar alguns dados.
          </p>
        </div>
        <dl className="flex flex-col gap-4">
          {lgpdSummary(nutriName).map((row) => (
            <div key={row.term} className="flex flex-col">
              <dt className="type-body font-semibold">{row.term}</dt>
              <dd className="type-body text-text-secondary">{row.text}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap items-center gap-x-4">
          <button
            type="button"
            onClick={() => setReaderOpen(true)}
            className="inline-flex min-h-12 items-center type-body-sm font-medium text-primary underline underline-offset-4 sm:min-h-10"
          >
            Ler o termo completo
          </button>
          <span className="type-caption text-text-tertiary">{TERMS_VERSION_LABEL}</span>
        </div>
        <ConsentCheckbox
          id="convite-lgpd"
          checked={lgpd}
          onChange={(v) => {
            setLgpd(v);
            if (v) setLgpdError(false);
          }}
          error={lgpdError ? "Marque a caixa para continuar." : null}
        >
          Autorizo o tratamento dos meus dados pessoais e de saúde para o meu acompanhamento nutricional.
        </ConsentCheckbox>
        <p className="type-body-sm text-text-secondary">
          Você pode não autorizar. Nesse caso, não conseguimos criar seu acesso e {firstName(nutriName)} pode combinar outra forma de entregar o plano.
        </p>
        <Button variant="primary" onClick={submitLgpd} disabled={submitting}>
          {submitting ? "Registrando…" : remote ? "Autorizar e continuar" : "Autorizar e concluir"}
        </Button>
        <Dialog
          open={readerOpen}
          onClose={() => setReaderOpen(false)}
          title={TERM_TITLES.lgpd}
          description={TERMS_VERSION_LABEL}
          footer={
            <Button variant="primary" onClick={() => setReaderOpen(false)}>
              Voltar
            </Button>
          }
        >
          <TermText kind="lgpd" nutritionist={nutritionist} />
        </Dialog>
      </>
    );
  }

  if (presencial) {
    return (
      <>
        <h1 ref={titleRef} tabIndex={-1} className={TITLE}>
          Prefere o atendimento presencial?
        </h1>
        <p className="type-body text-text-secondary">
          Tudo bem. Sem este aceite, {nutriName} não pode atender você a distância. Fale com {firstName(nutriName)} para combinar o atendimento presencial.
        </p>
        <div className="flex flex-col gap-2">
          <a
            href={whatsappUrl(
              nutritionist.phone,
              `Olá, ${firstName(nutriName)}! Aqui é ${patientFirst}. Recebi o convite do Nutrindo e prefiro o atendimento presencial.`,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClasses("primary")}
          >
            <MessageCircle aria-hidden="true" className="size-4" />
            Falar com {firstName(nutriName)} no WhatsApp
          </a>
          <Button variant="ghost" onClick={() => setPresencial(false)}>
            Voltar ao termo
          </Button>
        </div>
      </>
    );
  }

  return (
    <TcleStep
      titleRef={titleRef}
      patientFirstName={patientFirst}
      nutritionist={nutritionist}
      tcleOnly={tcleOnly}
      header={
        tcleOnly ? null : (
          <>
            {back(2)}
            <StepIndicator step={3} total={total} />
          </>
        )
      }
      errorAlert={errorAlert}
      checked={tcle}
      onCheckedChange={(v) => {
        setTcle(v);
        if (v) setTcleError(false);
      }}
      error={tcleError}
      submitting={submitting}
      onSubmit={submitTcle}
      onPreferPresencial={() => setPresencial(true)}
    />
  );
}

type TcleStepProps = {
  titleRef: RefObject<HTMLHeadingElement | null>;
  patientFirstName: string;
  nutritionist: Nutritionist;
  tcleOnly: boolean;
  header: ReactNode;
  errorAlert: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  error: boolean;
  submitting: boolean;
  onSubmit: () => void;
  onPreferPresencial: () => void;
};

function TcleStep({
  titleRef,
  patientFirstName,
  nutritionist,
  tcleOnly,
  header,
  errorAlert,
  checked,
  onCheckedChange,
  error,
  submitting,
  onSubmit,
  onPreferPresencial,
}: TcleStepProps) {
  const nutriName = nutritionist.name;
  return (
    <>
      {header}
      {errorAlert}
      <div className="flex flex-col gap-2">
        <h1 ref={titleRef} tabIndex={-1} className={TITLE}>
          Atendimento a distância
        </h1>
        <p className="type-body text-text-secondary">
          {tcleOnly
            ? `${nutriName} passou a atender você a distância. Falta só este aceite.`
            : `${nutriName} vai atender você a distância. O Conselho Federal de Nutrição pede que você conheça e aceite as condições abaixo antes do primeiro atendimento.`}
        </p>
      </div>
      <Alert tone="info">Em resumo: o atendimento a distância tem limites, é sigiloso e não pode ser gravado, e você pode preferir o presencial.</Alert>
      <section aria-labelledby="tcle-titulo" className="flex flex-col gap-4">
        <div className="flex flex-col">
          <h2 id="tcle-titulo" className="type-h4">
            Termo de Consentimento Livre e Esclarecido
          </h2>
          <p className="type-caption text-text-tertiary">{TERMS_VERSION_LABEL} · modelo da Res. CFN 760/2023</p>
        </div>
        <p className="type-body">Declaro que recebi estas informações e estou de acordo:</p>
        <ol className="flex list-decimal flex-col gap-2 pl-6 type-body text-text marker:text-text-tertiary marker:tabular-nums">
          {TCLE_ITEMS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
        <p className="rounded-sm bg-surface-muted p-4 type-body-sm text-text-secondary [overflow-wrap:anywhere]">
          Paciente: {patientFirstName} · Nutricionista: {nutriName}, {crnLabel(nutritionist)} · {nutritionist.email} · {fmtPhone(nutritionist.phone)}
        </p>
      </section>
      <ConsentCheckbox id="convite-tcle" checked={checked} onChange={onCheckedChange} error={error ? "Marque a caixa para aceitar o termo." : null}>
        Li e aceito o Termo de Consentimento Livre e Esclarecido para atendimento a distância.
      </ConsentCheckbox>
      <div className="flex flex-col gap-2">
        <Button variant="primary" onClick={onSubmit} disabled={submitting}>
          {submitting ? "Registrando…" : tcleOnly ? "Aceitar e continuar" : "Aceitar e concluir"}
        </Button>
        <Button variant="ghost" onClick={onPreferPresencial}>
          Prefiro atendimento presencial
        </Button>
      </div>
    </>
  );
}

const CONSENT_LABELS: Record<ConsentKind, string> = {
  lgpd: "Autorização de dados de saúde",
  tcle: "TCLE de atendimento a distância",
};

/** Conclusão: termos registrados e senha opcional. */
function InviteDone({ firstName: patientFirst, consents, at }: { firstName: string; consents: ConsentKind[]; at: string }) {
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [values, setValues] = useState({ password: "", confirmPassword: "" });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const errors = submitted ? validate(newPasswordSchema, values) : {};

  // O botão de concluir some com a troca de tela: o foco vai para o título (como nos passos).
  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  const savePassword = async () => {
    setSubmitted(true);
    const errs = validate(newPasswordSchema, values);
    if (Object.keys(errs).length) {
      focusFirstError(errs, ["password", "confirmPassword"], "convite-senha");
      return;
    }
    setSaving(true);
    setSaveError(null);
    const { error } = await createClient().auth.updateUser({ password: values.password });
    setSaving(false);
    if (error) {
      setSaveError(error.code === "same_password" ? "Esta já é a sua senha." : "Não foi possível salvar a senha. Tente de novo.");
      return;
    }
    setSaved(true);
  };

  return (
    <>
      <span className="grid size-12 place-items-center rounded-md bg-success-bg text-success">
        <CircleCheck aria-hidden="true" className="size-6" strokeWidth={1.5} />
      </span>
      <h1 ref={titleRef} tabIndex={-1} className={TITLE}>
        Tudo certo{patientFirst ? `, ${patientFirst}` : ""}
      </h1>
      <ul className="flex flex-col gap-2">
        {consents.map((kind) => (
          <li key={kind} className="flex items-start gap-2 type-body">
            <CircleCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-success" />
            <span>
              {CONSENT_LABELS[kind]} · v{TERMS_VERSION} ·{" "}
              <span className="tabular-nums">
                {fmtDateFull(at)}, {fmtTime(at)}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="type-body text-text-secondary">Você encontra os termos em Perfil.</p>
      <Link href="/p/hoje" className={buttonClasses("primary")}>
        Abrir meu plano
      </Link>
      <div className="flex flex-col gap-4 border-t border-border pt-4">
        {saved ? (
          <p role="status" className="flex items-center gap-2 type-body-sm text-success">
            <CircleCheck aria-hidden="true" className="size-4" />
            Senha salva
          </p>
        ) : (
          <>
            <button
              type="button"
              aria-expanded={passwordOpen}
              aria-controls="convite-senha"
              onClick={() => setPasswordOpen((o) => !o)}
              className="inline-flex min-h-12 items-center self-start type-body-sm font-medium text-primary underline-offset-4 hover:underline sm:min-h-10"
            >
              Criar ou trocar a senha (opcional)
            </button>
            {passwordOpen && (
              <div id="convite-senha" className="flex flex-col gap-4">
                <p className="type-body-sm text-text-secondary">
                  Você pode entrar sempre pelo link que enviamos por e-mail. A senha é só uma alternativa.
                </p>
                {saveError && <Alert tone="danger">{saveError}</Alert>}
                <Field label="Senha" htmlFor="convite-senha-password" error={errors.password} hint="Pelo menos 8 caracteres.">
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={values.password}
                    onChange={(e) => setValues((v) => ({ ...v, password: e.target.value }))}
                  />
                </Field>
                <Field label="Confirmar senha" htmlFor="convite-senha-confirmPassword" error={errors.confirmPassword}>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={values.confirmPassword}
                    onChange={(e) => setValues((v) => ({ ...v, confirmPassword: e.target.value }))}
                  />
                </Field>
                <Button variant="secondary" onClick={() => void savePassword()} disabled={saving}>
                  {saving ? "Salvando…" : "Salvar senha"}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

/** Indicador usado enquanto a conclusão do TCLE leva o paciente para Hoje. */
function OpeningPlan() {
  return (
    <div role="status" className="flex flex-col items-center gap-4 py-8 text-center">
      <LoaderCircle aria-hidden="true" className="size-8 animate-spin text-primary motion-reduce:animate-none" strokeWidth={1.5} />
      <p className="type-body text-text-secondary">Abrindo seu plano…</p>
    </div>
  );
}
