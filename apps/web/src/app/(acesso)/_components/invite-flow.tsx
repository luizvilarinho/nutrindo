"use client";

import { ChevronLeft, CircleCheck, Clock, LoaderCircle, MailQuestion, MessageCircle, ShieldOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { TermText } from "@/components/domain/term-text";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { firstName, fmtDateFull, fmtPhone, fmtTime } from "@/lib/format";
import { acceptInvite, setPatientPassword, signOut } from "@/lib/mock/actions";
import { getPatient, inviteByToken } from "@/lib/mock/selectors";
import { getDb, useDb, useHydrated } from "@/lib/mock/store";
import type { ConsentKind, MockDb, Nutritionist, Patient } from "@/lib/mock/types";
import { crnLabel, lgpdSummary, TCLE_ITEMS, TERM_TITLES, TERMS_VERSION_LABEL } from "@/lib/terms";
import { emailSchema } from "@/lib/validation";
import { whatsappUrl } from "@/lib/whatsapp";
import { AuthSkeleton } from "./auth-skeleton";
import { ConsentCheckbox } from "./consent-checkbox";
import { focusFirstError, newPasswordSchema, validate } from "./form-utils";
import { StepIndicator } from "./step-indicator";

const TITLE = "type-h2 outline-none [overflow-wrap:anywhere]";

function hasConsent(patient: Patient, kind: ConsentKind): boolean {
  return patient.consents.some((c) => c.kind === kind);
}

/** Nome de quem está conectado quando a sessão não é do paciente do convite. */
function otherSessionName(db: MockDb, patientId: string): string | null {
  const s = db.session;
  if (!s) return null;
  if (s.role === "nutricionista") return db.nutritionist.name;
  if (s.patientId === patientId) return null;
  return getPatient(db, s.patientId)?.name ?? "outra pessoa";
}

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
  <Link href="/entrar/paciente" className={buttonClasses("secondary")}>
    Já tenho acesso, entrar
  </Link>
);

/** Aceite do convite: confirma a pessoa, consentimento LGPD e, no atendimento a distância, o TCLE. */
export function InviteFlow({ token }: { token: string }) {
  const hydrated = useHydrated();
  const db = useDb();
  const [completed, setCompleted] = useState<"done" | "opening" | null>(null);

  if (!hydrated) return <AuthSkeleton />;

  const found = inviteByToken(db, token);
  if (!found) {
    return (
      <StatusView
        icon={<MailQuestion aria-hidden="true" className="size-6" strokeWidth={1.5} />}
        title="Não encontramos este convite"
        text="O link pode estar incompleto. Abra de novo o link que você recebeu ou peça outro a quem acompanha você."
        action={ENTER_LINK}
      />
    );
  }

  const { patient, invite } = found;
  const nutritionist = db.nutritionist;

  if (completed === "done") return <InviteDone patient={patient} />;
  if (completed === "opening") return <OpeningPlan />;

  if (!patient.active || invite.status === "revogado") {
    return (
      <StatusView
        icon={<ShieldOff aria-hidden="true" className="size-6" strokeWidth={1.5} />}
        title="Este convite não está mais disponível"
        text="Fale com quem acompanha você para receber um novo."
        action={ENTER_LINK}
      />
    );
  }

  if (invite.status === "expirado") {
    return (
      <StatusView
        icon={<Clock aria-hidden="true" className="size-6" strokeWidth={1.5} />}
        title="Este convite expirou"
        text="Por segurança, os convites valem por tempo limitado. Peça um novo convite a quem acompanha você."
        action={ENTER_LINK}
      />
    );
  }

  const tcleOnly = invite.status === "aceito";
  if (tcleOnly && !(patient.remoteCare && !hasConsent(patient, "tcle"))) {
    const signedIn = db.session?.role === "paciente" && db.session.patientId === patient.id;
    return (
      <StatusView
        icon={<CircleCheck aria-hidden="true" className="size-6" strokeWidth={1.5} />}
        title="Seu acesso já está ativo"
        text="Você já aceitou este convite. Entre com o link enviado para o seu e-mail."
        action={
          <Link href={signedIn ? "/p/hoje" : "/entrar/paciente"} className={buttonClasses("primary")}>
            {signedIn ? "Abrir meu plano" : "Entrar"}
          </Link>
        }
      />
    );
  }

  const other = otherSessionName(db, patient.id);
  if (other) {
    return (
      <>
        <h1 className="type-h2">Convite do Nutrindo</h1>
        <Alert tone="warning">Você está conectado como {other}. Saia para abrir este convite.</Alert>
        <Button variant="primary" onClick={signOut}>
          Sair e continuar
        </Button>
      </>
    );
  }

  return (
    <InviteSteps
      key={patient.id}
      token={token}
      patient={patient}
      nutritionist={nutritionist}
      tcleOnly={tcleOnly}
      onComplete={setCompleted}
    />
  );
}

type StepsProps = {
  token: string;
  patient: Patient;
  nutritionist: Nutritionist;
  /** Convite já aceito e o TCLE pendente (atendimento a distância marcado depois). */
  tcleOnly: boolean;
  /** "done": mostra a conclusão; "opening": segue para Hoje (só TCLE pendente). */
  onComplete: (next: "done" | "opening") => void;
};

function InviteSteps({ token, patient, nutritionist, tcleOnly, onComplete }: StepsProps) {
  const router = useRouter();
  const total = patient.remoteCare ? 3 : 2;
  const [step, setStep] = useState(tcleOnly ? 3 : 1);
  const [notMe, setNotMe] = useState(false);
  const [presencial, setPresencial] = useState(false);
  const [lgpd, setLgpd] = useState(false);
  const [tcle, setTcle] = useState(false);
  const [lgpdError, setLgpdError] = useState(false);
  const [tcleError, setTcleError] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  // Paciente sem e-mail no cadastro informa o e-mail no passo 1, para conseguir entrar depois.
  const askEmail = !patient.email && !tcleOnly;
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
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
  const patientFirst = firstName(patient.name);

  const finish = () => {
    setSubmitError(false);
    setSubmitting(true);
    const consents: ConsentKind[] = tcleOnly ? ["tcle"] : patient.remoteCare ? ["lgpd", "tcle"] : ["lgpd"];
    const result = acceptInvite(token, { consents, email: askEmail ? email.trim() : undefined });
    if (!result.ok) {
      setSubmitting(false);
      setSubmitError(true);
      return;
    }
    if (tcleOnly) {
      onComplete("opening");
      router.push("/p/hoje");
      return;
    }
    onComplete("done");
  };

  const submitLgpd = () => {
    if (!lgpd) {
      setLgpdError(true);
      focusFirstError({ lgpd: "erro" }, ["lgpd"], "convite");
      return;
    }
    if (patient.remoteCare) setStep(3);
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

  const errorAlert = submitError && (
    <Alert
      tone="danger"
      action={
        <Button size="sm" variant="secondary" onClick={finish}>
          Tentar de novo
        </Button>
      }
    >
      Não foi possível registrar seu aceite. Verifique a conexão e tente de novo.
    </Alert>
  );

  const confirmIdentity = () => {
    if (askEmail) {
      const parsed = emailSchema.safeParse(email);
      const value = email.trim().toLowerCase();
      const taken = parsed.success && getDb().patients.some((p) => p.id !== patient.id && p.email?.toLowerCase() === value);
      const error = !parsed.success
        ? parsed.error.issues[0]?.message ?? "Informe o e-mail"
        : taken
          ? "Este e-mail já está em outro cadastro. Use outro ou fale com quem acompanha você."
          : null;
      setEmailError(error);
      if (error) {
        document.getElementById("convite-email")?.focus();
        return;
      }
    }
    setStep(2);
  };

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
    const terms = patient.remoteCare ? "2 termos. Leva cerca de 2 minutos." : "1 termo. Leva cerca de 1 minuto.";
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
          <p className="font-medium [overflow-wrap:anywhere]">{patient.name}</p>
          {patient.email && <p className="type-body-sm text-text-secondary [overflow-wrap:anywhere]">{patient.email}</p>}
        </div>
        {askEmail && (
          <Field
            label="Seu e-mail"
            htmlFor="convite-email"
            required
            error={emailError}
            hint="É por ele que você entra no Nutrindo nas próximas vezes."
          >
            <Input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(null);
              }}
            />
          </Field>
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
          <Button variant="primary" onClick={confirmIdentity}>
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
          {submitting ? "Registrando…" : patient.remoteCare ? "Autorizar e continuar" : "Autorizar e concluir"}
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
      patient={patient}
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
  patient: Patient;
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
  patient,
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
          Paciente: {patient.name} · Nutricionista: {nutriName}, {crnLabel(nutritionist)} · {nutritionist.email} · {fmtPhone(nutritionist.phone)}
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

/** Conclusão: termos registrados, cópia por e-mail e senha opcional. */
function InviteDone({ patient }: { patient: Patient }) {
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [values, setValues] = useState({ password: "", confirmPassword: "" });
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(patient.hasPassword);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const errors = submitted ? validate(newPasswordSchema, values) : {};

  // O botão de concluir some com a troca de tela: o foco vai para o título (como nos passos).
  useEffect(() => {
    titleRef.current?.focus();
  }, []);
  const labels: Record<ConsentKind, string> = {
    lgpd: "Autorização de dados de saúde",
    tcle: "TCLE de atendimento a distância",
  };
  const consents = (["lgpd", "tcle"] as const).map((k) => patient.consents.find((c) => c.kind === k)).filter((c) => c !== undefined);

  const savePassword = () => {
    setSubmitted(true);
    const errs = validate(newPasswordSchema, values);
    if (Object.keys(errs).length) {
      focusFirstError(errs, ["password", "confirmPassword"], "convite-senha");
      return;
    }
    setPatientPassword(patient.id);
    setSaved(true);
  };

  return (
    <>
      <span className="grid size-12 place-items-center rounded-md bg-success-bg text-success">
        <CircleCheck aria-hidden="true" className="size-6" strokeWidth={1.5} />
      </span>
      <h1 ref={titleRef} tabIndex={-1} className={TITLE}>
        Tudo certo, {firstName(patient.name)}
      </h1>
      <ul className="flex flex-col gap-2">
        {consents.map((c) => (
          <li key={c.kind} className="flex items-start gap-2 type-body">
            <CircleCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-success" />
            <span>
              {labels[c.kind]} · v{c.version} ·{" "}
              <span className="tabular-nums">
                {fmtDateFull(c.acceptedAt)}, {fmtTime(c.acceptedAt)}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="type-body text-text-secondary">
        {patient.email ? (
          <>
            Enviamos uma cópia para <span className="font-medium text-text [overflow-wrap:anywhere]">{patient.email}</span>.{" "}
          </>
        ) : null}
        Você também encontra os termos em Perfil.
      </p>
      <Link href="/p/hoje" className={buttonClasses("primary")}>
        Abrir meu plano
      </Link>
      <div className="flex flex-col gap-4 border-t border-border pt-4">
        {saved ? (
          <p role="status" className="flex items-center gap-2 type-body-sm text-success">
            <CircleCheck aria-hidden="true" className="size-4" />
            Senha criada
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
              Criar uma senha (opcional)
            </button>
            {passwordOpen && (
              <div id="convite-senha" className="flex flex-col gap-4">
                <p className="type-body-sm text-text-secondary">
                  Você pode entrar sempre pelo link que enviamos por e-mail. A senha é só uma alternativa.
                </p>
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
                <Button variant="secondary" onClick={savePassword}>
                  Salvar senha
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
