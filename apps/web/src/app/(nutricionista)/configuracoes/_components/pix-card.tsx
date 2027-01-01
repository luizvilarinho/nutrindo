"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { errorCode, errorMessage } from "@/lib/api/errors";
import { usePixSettings, useRemovePix, useSavePix } from "@/lib/api/pix";
import { confirmPassword } from "@/lib/auth/confirm-password";
import { pixSetupHref } from "@/lib/links";
import { displayPixKey, PIX_KEY_TYPES, pixKeyTypeLabel } from "@/lib/pix";
import { fieldErrors, normalizePixKey, passwordSchema, pixSettingsSchema, type PixKeyType, type PixSettings } from "@nutrindo/core";
import { z } from "zod";
import { SignInAgainDialog } from "./sign-in-again-dialog";

const SAVE_ERROR = "Não foi possível salvar. Tente de novo.";

/** O que acontece com as cobranças abertas quando a chave muda; null sem cobrança aberta. */
function chargesText(openCharges: number): string | null {
  if (openCharges === 0) return null;
  return `${openCharges === 1 ? "1 cobrança em aberto deixa de valer." : `${openCharges} cobranças em aberto deixam de valer.`} Será preciso cobrar de novo.`;
}

/** Paciente que estava sendo cobrado (`?paciente=`): só um uuid, nunca um endereço. */
function chargedPatientId(): string | null {
  if (typeof window === "undefined") return null;
  return z.uuid().safeParse(new URLSearchParams(window.location.search).get("paciente")).data ?? null;
}

type Account = { email: string; hasPassword: boolean };

/** Dados para receber: a chave Pix usada nas cobranças dos pacientes. */
export function PixCard({ email, hasPassword, defaultName }: Account & { defaultName: string }) {
  const query = usePixSettings();
  const [dialog, setDialog] = useState<"salvar" | "remover" | "entrar" | null>(null);

  // Os links "Cadastrar chave Pix" e "Alterar chave" da cobrança chegam em #receber antes de o cartão existir.
  useEffect(() => {
    if (window.location.hash === "#receber") document.getElementById("receber")?.scrollIntoView();
  }, []);

  /** Sem senha e sem entrada recente, pede para entrar antes de a pessoa preencher. */
  function start(next: "salvar" | "remover") {
    setDialog(!hasPassword && query.data && !query.data.recentSignIn ? "entrar" : next);
  }

  // Quem veio da cobrança já encontra o formulário aberto.
  const loaded = query.data !== undefined;
  const openFromCharge = useEffectEvent(() => {
    if (chargedPatientId()) start("salvar");
  });
  useEffect(() => {
    if (!loaded) return;
    const timer = window.setTimeout(() => openFromCharge());
    return () => window.clearTimeout(timer);
  }, [loaded]);

  /** Fecha só o próprio diálogo: ao ser trocado por "Entre de novo", o anterior avisa que fechou depois da troca. */
  const close = (which: typeof dialog) => () => setDialog((current) => (current === which ? null : current));
  const router = useRouter();
  const dialogRef = useRef(dialog);
  useLayoutEffect(() => {
    dialogRef.current = dialog;
  }, [dialog]);
  /** Desistir, para quem veio da cobrança, volta ao paciente. Não vale ao salvar nem ao trocar de diálogo. */
  const cancel = (which: typeof dialog) => () => {
    if (dialogRef.current !== which) return;
    const patientId = chargedPatientId();
    setDialog(null);
    if (patientId) router.replace(`/pacientes/${patientId}/consultas`);
  };
  const account = { email, hasPassword, onNeedsSignIn: () => setDialog("entrar") };
  const pix = query.data?.pix ?? null;
  const patientId = dialog === "entrar" ? chargedPatientId() : null;

  return (
    <Card id="receber" className="scroll-mt-20">
      <CardHeader
        title="Dados para receber"
        description="Usados só para gerar a cobrança por Pix dos seus pacientes. O dinheiro cai direto na sua conta."
      />
      {query.isPending ? (
        <p className="type-body-sm text-text-secondary">Carregando…</p>
      ) : query.isError ? (
        <div className="flex flex-col items-start gap-4">
          <p className="type-body-sm text-text-secondary">Não foi possível carregar os dados para receber.</p>
          <Button onClick={() => query.refetch()}>Tentar de novo</Button>
        </div>
      ) : pix ? (
        <>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <Item label="Tipo de chave">{pixKeyTypeLabel(pix.keyType)}</Item>
            <Item label="Chave Pix">{displayPixKey(pix)}</Item>
            <Item label="Nome de quem recebe">{pix.holderName}</Item>
            <Item label="Cidade">{pix.city}</Item>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => start("salvar")}>Alterar chave</Button>
            <Button variant="danger" onClick={() => start("remover")}>
              Remover chave
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-start gap-4">
          <p className="type-body-sm text-text-secondary">Você ainda não cadastrou uma chave Pix.</p>
          <Button onClick={() => start("salvar")}>Cadastrar chave Pix</Button>
        </div>
      )}
      {dialog === "salvar" && <SaveDialog {...account} onClose={close("salvar")} onCancel={cancel("salvar")} pix={pix} openCharges={query.data?.openCharges ?? 0} defaultName={defaultName} />}
      {dialog === "remover" && <RemoveDialog {...account} onClose={close("remover")} openCharges={query.data?.openCharges ?? 0} />}
      {dialog === "entrar" && (
        <SignInAgainDialog
          description="Para mudar os dados para receber, entre de novo. Depois, volte aqui."
          next={patientId ? pixSetupHref(patientId) : undefined}
          onClose={cancel("entrar")}
        />
      )}
    </Card>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="type-body-sm text-text-tertiary">{label}</dt>
      <dd className="type-body break-words text-text">{children}</dd>
    </div>
  );
}

type DialogProps = Account & { onClose: () => void; onNeedsSignIn: () => void; openCharges: number };

/** Confere a senha (quando a conta tem) e roda a ação; a API ainda exige entrada recente. */
function useConfirmed({ email, hasPassword, onNeedsSignIn }: DialogProps) {
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function reject(message: string) {
    setPasswordError(message);
    document.getElementById("pix-password")?.focus();
  }

  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    if (hasPassword && !passwordSchema.safeParse(password).success) return reject("Senha incorreta. Ela tem pelo menos 8 caracteres.");
    setBusy(true);
    setPasswordError(null);
    setFailure(null);
    try {
      if (hasPassword && !(await confirmPassword(email, password))) return reject("Senha incorreta.");
      await action();
    } catch (e) {
      if (errorCode(e) === "PRECONDITION_FAILED") onNeedsSignIn();
      else setFailure(errorMessage(e, SAVE_ERROR));
    } finally {
      setBusy(false);
    }
  }

  const fields = (
    <>
      {hasPassword && (
        <Field
          label="Senha do Nutrindo"
          htmlFor="pix-password"
          required
          error={passwordError}
          help="É a mesma senha que você usa para entrar no Nutrindo, não a do seu banco. Pedimos de novo para confirmar que é você."
        >
          <Input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setPasswordError(null);
            }}
          />
        </Field>
      )}
      {failure && <Alert tone="danger">{failure}</Alert>}
    </>
  );
  return { run, busy, fields };
}

function SaveDialog(props: DialogProps & { onCancel: () => void; pix: PixSettings | null; defaultName: string }) {
  const { pix, openCharges, defaultName, onClose, onCancel } = props;
  const toast = useToast();
  const router = useRouter();
  const save = useSavePix();
  const { run, busy, fields } = useConfirmed(props);
  const [values, setValues] = useState<PixSettings>(
    pix ? { ...pix, key: displayPixKey(pix) } : { keyType: "aleatoria", key: "", holderName: defaultName, city: "" },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const keyChanged = pix !== null && (values.keyType !== pix.keyType || normalizePixKey(values.keyType, values.key) !== pix.key);
  const charges = keyChanged ? chargesText(openCharges) : null;

  function check(v: PixSettings) {
    const r = pixSettingsSchema.safeParse(v);
    const errs: Record<string, string> = r.success ? {} : fieldErrors(r.error);
    setErrors(errs);
    return { errs, data: r.success ? r.data : null };
  }

  function set(patch: Partial<PixSettings>) {
    const next = { ...values, ...patch };
    setValues(next);
    if (submitted) check(next);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    const { errs, data } = check(values);
    if (!data) {
      const first = (["key", "holderName", "city"] as const).find((k) => errs[k]);
      if (first) document.getElementById(`pix-${first}`)?.focus();
      return;
    }
    void run(async () => {
      await save.mutateAsync(data);
      onClose();
      toast("Dados salvos. Faça um Pix de teste de valor baixo para conferir.");
      const patientId = chargedPatientId();
      // Troca a entrada do histórico: voltar não reabre o formulário.
      if (patientId) router.replace(`/pacientes/${patientId}/consultas`);
    });
  }

  return (
    <Dialog
      open
      onClose={onCancel}
      placement="bottom"
      title="Dados para receber"
      footer={
        <>
          <Button onClick={onCancel}>Cancelar</Button>
          <Button variant="primary" type="submit" form="pix-form" disabled={busy}>
            {busy ? "Salvando…" : "Salvar dados"}
          </Button>
        </>
      }
    >
      <form id="pix-form" noValidate className="flex flex-col gap-4" onSubmit={submit}>
        <Alert tone="info">Quem paga vê a sua chave. A chave aleatória não mostra CPF, celular nem e-mail.</Alert>
        <Field label="Tipo de chave" htmlFor="pix-keyType" required>
          <Select value={values.keyType} onChange={(e) => set({ keyType: e.target.value as PixKeyType, key: "" })}>
            {PIX_KEY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Chave Pix" htmlFor="pix-key" required error={errors.key} hint={values.keyType === "aleatoria" && "Copie do app do seu banco, na área Pix."}>
          <Input
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode={values.keyType === "cpf" ? "numeric" : values.keyType === "telefone" ? "tel" : values.keyType === "email" ? "email" : "text"}
            value={values.key}
            onChange={(e) => set({ key: e.target.value })}
          />
        </Field>
        <Field
          label="Nome de quem recebe"
          htmlFor="pix-holderName"
          required
          error={errors.holderName}
          hint="Igual ao da conta no banco. O paciente confere este nome antes de pagar."
        >
          <Input autoComplete="name" value={values.holderName} onChange={(e) => set({ holderName: e.target.value })} />
        </Field>
        <Field
          label="Cidade"
          htmlFor="pix-city"
          required
          error={errors.city}
          help="O código Pix exige a cidade de quem recebe. Use a mesma do cadastro da sua conta no banco."
        >
          <Input autoComplete="address-level2" value={values.city} onChange={(e) => set({ city: e.target.value })} />
        </Field>
        {charges && <Alert tone="warning">{charges}</Alert>}
        {fields}
      </form>
    </Dialog>
  );
}

function RemoveDialog(props: DialogProps) {
  const { openCharges, onClose } = props;
  const toast = useToast();
  const remove = useRemovePix();
  const { run, busy, fields } = useConfirmed(props);
  const charges = chargesText(openCharges);

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      placement="bottom"
      title="Remover a chave Pix?"
      description={`Você deixa de cobrar por Pix pelo Nutrindo até cadastrar outra.${charges ? ` ${charges}` : ""}`}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="danger" type="submit" form="pix-remove-form" disabled={busy}>
            {busy ? "Removendo…" : "Remover chave"}
          </Button>
        </>
      }
    >
      <form
        id="pix-remove-form"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await remove.mutateAsync();
            onClose();
            toast("Chave removida.");
          });
        }}
      >
        {fields}
      </form>
    </Dialog>
  );
}
