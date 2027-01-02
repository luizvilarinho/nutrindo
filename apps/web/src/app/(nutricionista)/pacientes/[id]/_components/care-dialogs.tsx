"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, RadioGroup, Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { useAddPayment, useAddSession, useCreatePackage, useUpdatePackage } from "@/lib/api/care";
import { errorMessage } from "@/lib/api/errors";
import { fmtDateFull, toISODate } from "@/lib/format";
import {
  carePackageSchema,
  carePaymentSchema,
  careSessionSchema,
  centsInput,
  defaultDescription,
  fieldErrors,
  fmtCents,
  isOpenPackage,
  newId,
  packageEditErrors,
  packagesWithBalance,
  parseCents,
  parseDecimal,
  PAYMENT_METHOD_LABELS,
  type CareEntry,
  type CarePackage,
  type CarePackageKind,
  type CarePaymentKind,
  type CarePaymentMethod,
  type CareSessionResult,
} from "@nutrindo/core";
import { isPast, owedCents, packageRemainingLabel, receivedCents } from "../_lib/care";

const SAVE_ERROR = "Não foi possível salvar. Tente de novo.";
/** O cartão some quando a contratação termina: o aviso diz onde ela foi parar. */
const FINISHED = "Contratação concluída: ela fica no Histórico.";

type Errors = Record<string, string>;

type FormDialogProps = {
  title: string;
  description?: string;
  submitLabel: string;
  busyLabel: string;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: () => void;
  children: ReactNode;
};

/** Diálogo com formulário: painel inferior no celular, erro da gravação no fim e um botão que envia. */
export function FormDialog({ title, description, submitLabel, busyLabel, busy, error, onClose, onSubmit, children }: FormDialogProps) {
  const formId = useId();
  return (
    <Dialog
      open
      onClose={onClose}
      placement="bottom"
      title={title}
      description={description}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form={formId} disabled={busy}>
            {busy ? busyLabel : submitLabel}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!busy) onSubmit();
        }}
      >
        {children}
        {Boolean(error) && (
          // O botão fica fora da rolagem: leva o erro para a vista.
          <div ref={(el) => el?.scrollIntoView({ block: "nearest" })}>
            <Alert tone="danger">{errorMessage(error, SAVE_ERROR)}</Alert>
          </div>
        )}
      </form>
    </Dialog>
  );
}

/** Foca o primeiro campo com erro; os ids são `prefixo-campo`. */
export function focusFirstError(errors: Errors, order: string[], prefix: string) {
  const first = order.find((key) => errors[key]);
  if (first) document.getElementById(`${prefix}-${first}`)?.focus();
}

const METHODS = Object.entries(PAYMENT_METHOD_LABELS) as [CarePaymentMethod, string][];

/** Forma de pagamento. Use dentro de um `Field`. */
function MethodSelect({ value, onChange }: { value: CarePaymentMethod; onChange: (method: CarePaymentMethod) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as CarePaymentMethod)}>
      {METHODS.map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </Select>
  );
}

// ---------- Contratação ----------

type PackageForm = {
  kind: CarePackageKind;
  sessionCount: string;
  price: string;
  contractedOn: string;
  description: string;
  paymentDueOn: string;
  validUntil: string;
  usedBefore: string;
  /** "Já recebi": o pagamento do total entra junto. */
  received: boolean;
  method: CarePaymentMethod;
};

const PACKAGE_FIELDS = ["sessionCount", "priceCents", "paymentDueOn", "contractedOn", "description", "validUntil", "usedBefore"];

const emptyPackage = (kind: CarePackageKind): PackageForm => ({
  kind,
  sessionCount: "",
  price: "",
  contractedOn: toISODate(),
  description: "",
  paymentDueOn: "",
  validUntil: "",
  usedBefore: "0",
  received: false,
  method: "pix",
});

/** Contratação salva → formulário. A descrição padrão vira campo vazio, para acompanhar a quantidade. */
const packageToForm = (pkg: CarePackage): PackageForm => ({
  ...emptyPackage(pkg.kind),
  sessionCount: pkg.kind === "pacote" ? String(pkg.sessionCount) : "",
  price: centsInput(pkg.priceCents),
  contractedOn: pkg.contractedOn,
  description: pkg.description === defaultDescription(pkg.kind, pkg.sessionCount) ? "" : pkg.description,
  paymentDueOn: pkg.paymentDueOn ?? "",
  validUntil: pkg.validUntil ?? "",
  usedBefore: String(pkg.usedBefore),
});

/** Sem valor não há o que receber: a escolha some e a contratação é salva sem pagamento. */
const isReceived = (form: PackageForm) => form.received && parseCents(form.price) !== 0;

/** Texto digitado → dados da contratação. Campo que não está na tela (tipo avulsa, "Já recebi") não vai junto. */
function checkPackage(form: PackageForm) {
  const isPackage = form.kind === "pacote";
  const r = carePackageSchema.safeParse({
    kind: form.kind,
    description: form.description,
    sessionCount: isPackage ? parseDecimal(form.sessionCount) : 1,
    usedBefore: isPackage ? (parseDecimal(form.usedBefore) ?? 0) : 0,
    priceCents: parseCents(form.price),
    contractedOn: form.contractedOn,
    paymentDueOn: (!isReceived(form) && form.paymentDueOn) || null,
    validUntil: isPackage && form.validUntil ? form.validUntil : null,
  });
  return r.success ? { data: r.data, errors: {} as Errors } : { data: null, errors: fieldErrors(r.error) as Errors };
}

type PackageFieldsProps = {
  form: PackageForm;
  errors: Errors;
  onChange: (patch: Partial<PackageForm>) => void;
  /** Dentro de "Registrar consulta": o tipo já foi escolhido e a data é a da consulta. */
  nested?: boolean;
  /** Edição: a contratação salva. O pagamento tem registro próprio, então não se pergunta se já foi recebido. */
  editing?: CarePackage;
  /** Consequência de mudar o valor, logo abaixo dele. */
  priceNotice?: ReactNode;
};

function PackageFields({ form, errors, onChange, nested = false, editing, priceNotice }: PackageFieldsProps) {
  const isPackage = form.kind === "pacote";
  const count = parseDecimal(form.sessionCount);
  const received = isReceived(form);
  const priceCents = parseCents(form.price);
  const standard = defaultDescription(form.kind, count !== null && Number.isInteger(count) && count > 1 ? count : 4);
  return (
    <>
      {!nested && (
        <div className="flex flex-col gap-2">
          <span aria-hidden="true" className="type-body-sm font-medium text-text">
            Tipo
          </span>
          <Segmented
            full
            label="Tipo"
            value={form.kind}
            onChange={(kind) => onChange({ kind })}
            options={[
              { value: "pacote", label: "Pacote" },
              { value: "avulsa", label: "Consulta avulsa" },
            ]}
          />
          {!isPackage && errors.sessionCount && (
            <p role="alert" className="type-body-sm text-danger">
              {errors.sessionCount}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-col gap-4 sm:flex-row">
        {isPackage && (
          <Field label="Quantidade de consultas" htmlFor="package-sessionCount" required error={errors.sessionCount} className="sm:flex-1">
            <Input
              data-autofocus={nested ? undefined : ""}
              inputMode="numeric"
              placeholder="4"
              value={form.sessionCount}
              onChange={(e) => onChange({ sessionCount: e.target.value })}
            />
          </Field>
        )}
        <Field
          label="Valor total (R$)"
          htmlFor="package-priceCents"
          required
          error={errors.priceCents}
          hint="Use 0 se não houver cobrança."
          className="sm:flex-1"
        >
          <Input inputMode="decimal" placeholder="300,00" value={form.price} onChange={(e) => onChange({ price: e.target.value })} />
        </Field>
      </div>
      {priceNotice}
      {!editing && priceCents !== 0 && (
        <div className="flex flex-col gap-2">
          <span aria-hidden="true" className="type-body-sm font-medium text-text">
            Pagamento
          </span>
          <Segmented
            full
            label="Pagamento"
            value={received ? "sim" : "nao"}
            onChange={(v) => onChange({ received: v === "sim" })}
            options={[
              { value: "nao", label: "Ainda não recebi" },
              { value: "sim", label: "Já recebi" },
            ]}
          />
        </div>
      )}
      {received ? (
        <Field
          label="Forma"
          htmlFor="package-method"
          required
          hint={`${
            priceCents && form.contractedOn
              ? `Registramos ${fmtCents(priceCents)} recebidos em ${fmtDateFull(form.contractedOn)}.`
              : "Registramos o valor total como recebido no dia da contratação."
          } Recebeu só uma parte? Escolha “Ainda não recebi” e registre o pagamento depois.`}
        >
          <MethodSelect value={form.method} onChange={(method) => onChange({ method })} />
        </Field>
      ) : (
        <Field label="Pagamento até (opcional)" htmlFor="package-paymentDueOn" error={errors.paymentDueOn}>
          <Input type="date" value={form.paymentDueOn} onChange={(e) => onChange({ paymentDueOn: e.target.value })} />
        </Field>
      )}
      {!nested && (
        <Field label="Data da contratação" htmlFor="package-contractedOn" required error={errors.contractedOn}>
          <Input type="date" max={toISODate()} value={form.contractedOn} onChange={(e) => onChange({ contractedOn: e.target.value })} />
        </Field>
      )}
      <Field
        label="Descrição"
        htmlFor="package-description"
        error={errors.description}
        hint={`Se ficar em branco, usamos “${standard}”. O paciente vê este texto na cobrança: não escreva dados de saúde.`}
      >
        <Input autoComplete="off" placeholder={standard} value={form.description} onChange={(e) => onChange({ description: e.target.value })} />
      </Field>
      {isPackage && (
        <Field label="Pacote válido até (opcional)" htmlFor="package-validUntil" error={errors.validUntil}>
          <Input type="date" value={form.validUntil} onChange={(e) => onChange({ validUntil: e.target.value })} />
        </Field>
      )}
      {isPackage && (
        <Field
          label={editing ? "Usadas antes do Nutrindo" : "Consultas já usadas"}
          htmlFor="package-usedBefore"
          error={errors.usedBefore}
          hint={
            editing && editing.usedSessions > 0
              ? `Não conte ${editing.usedSessions === 1 ? "a consulta registrada aqui: ela já foi descontada" : `as ${editing.usedSessions} consultas registradas aqui: elas já foram descontadas`}.`
              : "Para pacotes que começaram antes de usar o Nutrindo."
          }
        >
          <Input inputMode="numeric" value={form.usedBefore} onChange={(e) => onChange({ usedBefore: e.target.value })} />
        </Field>
      )}
    </>
  );
}

export function PackageDialog({ patientId, onClose }: { patientId: string; onClose: () => void }) {
  const toast = useToast();
  const create = useCreatePackage();
  const [id] = useState(newId);
  const [paymentId] = useState(newId);
  const [form, setForm] = useState(() => emptyPackage("pacote"));
  const [submitted, setSubmitted] = useState(false);
  const { data, errors } = checkPackage(form);
  const received = isReceived(form) ? { id: paymentId, method: form.method } : undefined;

  function submit() {
    setSubmitted(true);
    if (!data) return focusFirstError(errors, PACKAGE_FIELDS, "package");
    create.mutate(
      { id, patientId, data, received },
      {
        onSuccess: () => {
          onClose();
          toast(received ? "Contratação e pagamento salvos." : "Contratação salva.");
        },
      },
    );
  }

  return (
    <FormDialog
      title="Nova contratação"
      submitLabel="Salvar contratação"
      busyLabel="Salvando…"
      busy={create.isPending}
      error={create.error}
      onClose={onClose}
      onSubmit={submit}
    >
      <PackageFields form={form} errors={submitted ? errors : {}} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} />
    </FormDialog>
  );
}

/** Corrige os dados de uma contratação. `openCharge`: valor do link que deixa de valer se o preço mudar. */
export function EditPackageDialog({ pkg, openCharge, onClose }: { pkg: CarePackage; openCharge: number | undefined; onClose: () => void }) {
  const toast = useToast();
  const update = useUpdatePackage();
  const [form, setForm] = useState(() => packageToForm(pkg));
  const [submitted, setSubmitted] = useState(false);
  const checked = checkPackage(form);
  const errors: Errors = checked.data ? { ...packageEditErrors(pkg, checked.data) } : checked.errors;
  const { data } = checked;
  // Estava tudo pago: um valor maior cria uma dívida que talvez só seja o pagamento digitado errado.
  const newDebt = data && isOpenPackage(pkg) && pkg.dueCents === 0 && receivedCents(pkg) > 0 ? data.priceCents - pkg.priceCents : 0;

  function submit() {
    setSubmitted(true);
    if (!data || Object.keys(errors).length > 0) return focusFirstError(errors, PACKAGE_FIELDS, "package");
    update.mutate(
      { patientId: pkg.patientId, packageId: pkg.id, data, updatedAt: pkg.updatedAt },
      {
        onSuccess: () => {
          onClose();
          toast("Contratação atualizada.");
        },
      },
    );
  }

  return (
    <FormDialog
      title="Editar contratação"
      description={pkg.paidCents > 0 || pkg.usedSessions > 0 ? "Os pagamentos e as consultas já registrados não mudam." : undefined}
      submitLabel="Salvar alterações"
      busyLabel="Salvando…"
      busy={update.isPending}
      error={update.error}
      onClose={onClose}
      onSubmit={submit}
    >
      <PackageFields
        editing={pkg}
        form={form}
        errors={submitted ? errors : {}}
        onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
        priceNotice={
          <>
            {data && newDebt > 0 && (
              <Alert tone="warning">
                Com o novo valor, {fmtCents(newDebt)} passam a contar como a receber. Se o paciente já pagou {fmtCents(data.priceCents)}, salve, anule o pagamento no
                Histórico e registre de novo.
              </Alert>
            )}
            {openCharge !== undefined && data && data.priceCents !== pkg.priceCents && (
              <Alert tone="warning">O link de {fmtCents(openCharge)} deixa de valer com o novo valor. Depois de salvar, cobre de novo.</Alert>
            )}
          </>
        }
      />
    </FormDialog>
  );
}

// ---------- Pagamento e devolução ----------

export function PaymentDialog({ patientId, pkg, kind, onClose }: { patientId: string; pkg: CarePackage; kind: CarePaymentKind; onClose: () => void }) {
  const refund = kind === "devolucao";
  const toast = useToast();
  const add = useAddPayment();
  const [id] = useState(newId);
  const [values, setValues] = useState(() => ({
    amount: refund ? "" : centsInput(owedCents(pkg)),
    paidOn: toISODate(),
    method: "pix" as CarePaymentMethod,
    note: "",
  }));
  const [submitted, setSubmitted] = useState(false);
  const result = carePaymentSchema.safeParse({ kind, ...values, amountCents: parseCents(values.amount) });
  const errors: Errors = submitted && !result.success ? fieldErrors(result.error) : {};

  function set(patch: Partial<typeof values>) {
    setValues((v) => ({ ...v, ...patch }));
  }

  function submit() {
    setSubmitted(true);
    if (!result.success) return focusFirstError(fieldErrors(result.error), ["amountCents", "paidOn", "note"], "payment");
    add.mutate(
      { id, patientId, packageId: pkg.id, data: result.data },
      {
        onSuccess: () => {
          onClose();
          const finished = !refund && pkg.state === "andamento" && pkg.remaining === 0 && result.data.amountCents === pkg.dueCents;
          toast(refund ? "Devolução registrada." : `Pagamento registrado.${finished ? ` ${FINISHED}` : ""}`);
        },
      },
    );
  }

  return (
    <FormDialog
      title={refund ? "Registrar devolução" : "Registrar pagamento"}
      description={pkg.description}
      submitLabel={refund ? "Registrar devolução" : "Registrar pagamento"}
      busyLabel="Registrando…"
      busy={add.isPending}
      error={add.error}
      onClose={onClose}
      onSubmit={submit}
    >
      <Field
        label="Valor (R$)"
        htmlFor="payment-amountCents"
        required
        error={errors.amountCents}
        hint={refund ? `Recebido até agora: ${fmtCents(receivedCents(pkg))}.` : `Falta receber ${fmtCents(owedCents(pkg))}.`}
      >
        <Input inputMode="decimal" placeholder="300,00" value={values.amount} onChange={(e) => set({ amount: e.target.value })} />
      </Field>
      {refund && isOpenPackage(pkg) && (
        <Alert tone="warning">
          O valor devolvido volta a contar como a receber.{" "}
          {pkg.state === "concluida"
            ? "Para não cobrar de novo, cancele aqui e use antes “Encerrar para devolver” no menu."
            : "Se o paciente desistiu, cancele aqui e use antes “Paciente desistiu” no menu."}
        </Alert>
      )}
      <div className="flex flex-col gap-4 sm:flex-row">
        <Field label="Dia" htmlFor="payment-paidOn" required error={errors.paidOn} className="sm:flex-1">
          <Input type="date" max={toISODate()} value={values.paidOn} onChange={(e) => set({ paidOn: e.target.value })} />
        </Field>
        <Field label="Forma" htmlFor="payment-method" required className="sm:flex-1">
          <MethodSelect value={values.method} onChange={(method) => set({ method })} />
        </Field>
      </div>
      <Field label="Observação (opcional)" htmlFor="payment-note" error={errors.note} hint="Só você vê.">
        <Input autoComplete="off" value={values.note} onChange={(e) => set({ note: e.target.value })} />
      </Field>
    </FormDialog>
  );
}

// ---------- Consulta ----------

/** Contratação existente (id), uma nova ou nenhuma. */
type Choice = "nova-avulsa" | "novo-pacote" | "nenhuma" | (string & {});

type SessionDialogProps = {
  patientId: string;
  packages: CarePackage[];
  /** Registro pelo cartão: a consulta é desta contratação e as outras opções não aparecem. */
  only?: CarePackage;
  history: CareEntry[];
  onClose: () => void;
};

export function SessionDialog({ patientId, packages, only, history, onClose }: SessionDialogProps) {
  const toast = useToast();
  const add = useAddSession();
  const [id] = useState(newId);
  const [paymentId] = useState(newId);
  // Fica como estava ao abrir: a lista não muda de lugar se os dados forem relidos.
  const [available] = useState(() => packagesWithBalance(only ? [only] : packages));
  const [registeredDays] = useState(() => new Set(history.flatMap((e) => (e.type === "consulta" && !e.voidedAt ? [e.date] : []))));
  const defaultChoice = (result: CareSessionResult): Choice => (result === "falta" ? "nenhuma" : (available[0]?.id ?? "nova-avulsa"));
  const [date, setDate] = useState(toISODate);
  const [result, setResult] = useState<CareSessionResult>("realizada");
  const [choice, setChoice] = useState<Choice>(() => defaultChoice("realizada"));
  const [form, setForm] = useState(() => emptyPackage("avulsa"));
  const [submitted, setSubmitted] = useState(false);

  const missed = result === "falta";
  const isNew = choice === "nova-avulsa" || choice === "novo-pacote";
  const chosen = available.find((p) => p.id === choice);
  const balanceOptions = available.map((p) => ({
    value: p.id,
    label: (
      <span className="line-clamp-2 break-words">
        {missed && "Descontar de "}
        {p.description}
      </span>
    ),
    description: `${packageRemainingLabel(p)} · contratação de ${fmtDateFull(p.contractedOn)}${isPast(p.validUntil) ? ` · venceu em ${fmtDateFull(p.validUntil)}` : ""}`,
  }));
  const session = careSessionSchema.safeParse({ date, result });
  const dateErrors: Errors = session.success ? {} : fieldErrors(session.error);
  const packageForm: PackageForm = { ...form, kind: choice === "novo-pacote" ? "pacote" : "avulsa", contractedOn: date };
  const newPackage = isNew ? checkPackage(packageForm) : null;
  const received = isNew && isReceived(packageForm) ? { id: paymentId, method: form.method } : undefined;

  function submit() {
    setSubmitted(true);
    if (!session.success) return focusFirstError(dateErrors, ["date"], "session");
    if (newPackage && !newPackage.data) return focusFirstError(newPackage.errors, PACKAGE_FIELDS, "package");
    add.mutate(
      {
        id,
        patientId,
        data: session.data,
        use: newPackage?.data
          ? { kind: "nova", data: newPackage.data, received }
          : choice === "nenhuma"
            ? { kind: "nenhuma" }
            : { kind: "pacote", packageId: choice },
      },
      {
        onSuccess: () => {
          onClose();
          const finished = chosen?.remaining === 1 && chosen.dueCents === 0;
          const saved = missed ? "Falta registrada." : received ? "Consulta e pagamento registrados." : "Consulta registrada.";
          toast(finished ? `${saved} ${FINISHED}` : saved);
        },
      },
    );
  }

  return (
    <FormDialog
      title="Registrar consulta"
      description={only && `${only.description} · ${packageRemainingLabel(only)}`}
      submitLabel="Registrar"
      busyLabel="Registrando…"
      busy={add.isPending}
      error={add.error}
      onClose={onClose}
      onSubmit={submit}
    >
      <Field label="Dia" htmlFor="session-date" required error={submitted ? dateErrors.date : null}>
        <Input type="date" max={toISODate()} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      {registeredDays.has(date) && (
        <Alert tone="warning">Já existe uma consulta ou falta registrada em {fmtDateFull(date)}. Registre outra só se foram duas.</Alert>
      )}
      <RadioGroup
        legend="O que aconteceu"
        name="session-result"
        value={result}
        onChange={(r) => {
          setResult(r);
          setChoice(defaultChoice(r));
        }}
        options={[
          { value: "realizada", label: "Consulta realizada" },
          { value: "falta", label: "O paciente faltou" },
        ]}
      />
      {(missed ? available.length > 0 : !only) && (
        <RadioGroup<Choice>
          legend={
            missed
              ? "Esta falta desconta do saldo?"
              : available.length > 0
                ? "Esta consulta é de qual contratação?"
                : "Este paciente não tem consultas no saldo. Como registrar?"
          }
          name="session-use"
          value={choice}
          onChange={setChoice}
          options={
            missed
              ? [{ value: "nenhuma", label: "Não descontar", description: "O saldo continua igual." }, ...balanceOptions]
              : [
                  ...balanceOptions,
                  { value: "nova-avulsa", label: "Criar consulta avulsa" },
                  { value: "novo-pacote", label: "Criar pacote" },
                  { value: "nenhuma", label: "Nenhuma (cortesia)", description: "Não desconta do saldo nem gera cobrança." },
                ]
          }
        />
      )}
      {chosen && isPast(chosen.validUntil) && (
        <Alert tone="warning">Este pacote venceu em {fmtDateFull(chosen.validUntil)}. Você decide se ainda atende por ele.</Alert>
      )}
      {newPackage && (
        <PackageFields
          nested
          form={packageForm}
          errors={submitted ? newPackage.errors : {}}
          onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
        />
      )}
    </FormDialog>
  );
}
