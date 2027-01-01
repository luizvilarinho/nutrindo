"use client";

import { strToU8, zipSync } from "fflate";
import { Download, LogOut } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { PageSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { errorCode } from "@/lib/api/errors";
import { useExportAll, useRecentExports } from "@/lib/api/exports";
import { useSettings, useUpdateSettings } from "@/lib/api/settings";
import { useSignOut } from "@/lib/api/viewer";
import { confirmPassword } from "@/lib/auth/confirm-password";
import { fmtDateFull, fmtPhone, fmtTime } from "@/lib/format";
import { SELLER } from "@/lib/legal";
import { fieldErrors, nutritionistSchema, passwordSchema, settingsSchema, type Nutritionist, type Settings } from "@nutrindo/core";
import { PixCard } from "./pix-card";
import { PlanCard } from "./plan-card";
import { SignInAgainDialog } from "./sign-in-again-dialog";

const CRN_REGIONS = Array.from({ length: 11 }, (_, i) => i + 1);

const EXPORT_CONTENTS = [
  "Pacientes e convites",
  "Anamneses",
  "Avaliações",
  "Metas e o histórico delas",
  "Planos com todas as versões",
  "Check-ins",
  "Modelos",
  "Alimentos próprios",
  "Contratações, pagamentos e consultas",
  "Dados para receber",
];

function Saved({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <p role="status" className="type-body-sm text-success">
      {show ? children : null}
    </p>
  );
}

/** O perfil é validado sem o e-mail: ele é o de acesso e não muda aqui. */
const profileSchema = nutritionistSchema.omit({ email: true });

/** Configurações: perfil, dados para receber, acompanhamento, exportação e conta. */
export function SettingsPage() {
  const query = useSettings();
  if (query.isPending) return <PageSkeleton />;
  if (query.isError) {
    return (
      <PageContainer>
        <PageHeader title="Configurações" />
        <ErrorState onRetry={() => query.refetch()} />
      </PageContainer>
    );
  }
  const { nutritionist, settings, hasPassword } = query.data;
  return (
    <PageContainer>
      <PageHeader title="Configurações" />
      <div className="flex w-full max-w-[880px] flex-col gap-6">
        <ProfileCard nutritionist={nutritionist} />
        <PixCard email={nutritionist.email} hasPassword={hasPassword} defaultName={nutritionist.name} />
        <PlanCard />
        <PreferencesCard settings={settings} />
        <ExportCard email={nutritionist.email} hasPassword={hasPassword} />
        <AccountCard />
      </div>
    </PageContainer>
  );
}

type ProfileValues = { name: string; email: string; phone: string; crnRegion: string; crnNumber: string };

function ProfileCard({ nutritionist }: { nutritionist: Nutritionist }) {
  const [values, setValues] = useState<ProfileValues>({
    name: nutritionist.name,
    email: nutritionist.email,
    phone: nutritionist.phone ? fmtPhone(nutritionist.phone) : "",
    crnRegion: String(nutritionist.crnRegion),
    crnNumber: nutritionist.crnNumber,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(false);
  const update = useUpdateSettings();

  function check(v: ProfileValues) {
    const r = profileSchema.safeParse(v);
    const errs: Record<string, string> = r.success ? {} : fieldErrors(r.error);
    return { errs, data: r.success ? r.data : null };
  }

  function set(field: keyof ProfileValues, value: string) {
    const next = { ...values, [field]: value };
    setValues(next);
    setSaved(false);
    if (submitted) setErrors(check(next).errs);
  }

  function save() {
    setSubmitted(true);
    const { errs, data } = check(values);
    setErrors(errs);
    const first = (["name", "crnRegion", "crnNumber", "phone"] as const).find((k) => errs[k]);
    if (first || !data) {
      if (first) document.getElementById(`profile-${first}`)?.focus();
      return;
    }
    update.mutate({ nutritionist: data }, { onSuccess: () => setSaved(true) });
  }

  return (
    <Card>
      <CardHeader title="Perfil profissional" description="Aparece no PDF do plano e para os seus pacientes." />
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Nome completo" htmlFor="profile-name" required error={errors.name}>
          <Input autoComplete="name" value={values.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <div className="flex flex-col gap-4 sm:flex-row">
          <Field label="Região do CRN" htmlFor="profile-crnRegion" required error={errors.crnRegion} className="sm:w-40">
            <Select value={values.crnRegion} onChange={(e) => set("crnRegion", e.target.value)}>
              {CRN_REGIONS.map((r) => (
                <option key={r} value={r}>
                  CRN-{r}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Número do CRN" htmlFor="profile-crnNumber" required error={errors.crnNumber} className="flex-1">
            <Input inputMode="numeric" value={values.crnNumber} onChange={(e) => set("crnNumber", e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row">
          <Field label="E-mail" htmlFor="profile-email" hint="É o e-mail de acesso." className="flex-1">
            <Input type="email" autoComplete="email" value={values.email} readOnly />
          </Field>
          <Field
            label="Telefone (contato)"
            htmlFor="profile-phone"
            required
            error={errors.phone}
            hint="Seus pacientes usam este número para falar com você pelo WhatsApp."
            className="flex-1"
          >
            <Input type="tel" autoComplete="tel" value={values.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
        </div>
        {update.isError && <Alert tone="danger">Não foi possível salvar o perfil. Tente de novo.</Alert>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-4">
          <Saved show={saved}>Perfil salvo.</Saved>
          <Button variant="primary" type="submit" disabled={update.isPending}>
            {update.isPending ? "Salvando…" : "Salvar perfil"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function PreferencesCard({ settings }: { settings: Settings }) {
  const [days, setDays] = useState(String(settings.inactivityDays));
  const [showNumbers, setShowNumbers] = useState(settings.showNumbersByDefault);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(false);
  const update = useUpdateSettings();

  function check(d: string, show: boolean) {
    const r = settingsSchema.safeParse({ inactivityDays: d, showNumbersByDefault: show });
    return r.success ? { err: null, data: r.data } : { err: fieldErrors(r.error).inactivityDays ?? null, data: null };
  }

  function save() {
    setSubmitted(true);
    const { err, data } = check(days, showNumbers);
    setError(err);
    if (!data) {
      document.getElementById("settings-days")?.focus();
      return;
    }
    update.mutate({ settings: data }, { onSuccess: () => setSaved(true) });
  }

  return (
    <Card>
      <CardHeader title="Acompanhamento" />
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field
          label="Destacar pacientes sem check-in há quantos dias"
          htmlFor="settings-days"
          required
          error={error}
          hint="Entre 1 e 30. Vale para o Início e a lista de pacientes."
          className="sm:max-w-80"
        >
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={30}
            value={days}
            onChange={(e) => {
              setDays(e.target.value);
              setSaved(false);
              if (submitted) setError(check(e.target.value, showNumbers).err);
            }}
          />
        </Field>
        <Checkbox
          label="Mostrar calorias e macros para novos pacientes"
          description="Você pode ocultar os números de cada paciente na página dele."
          checked={showNumbers}
          onChange={(e) => {
            setShowNumbers(e.target.checked);
            setSaved(false);
          }}
        />
        {update.isError && <Alert tone="danger">Não foi possível salvar as preferências. Tente de novo.</Alert>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-4">
          <Saved show={saved}>Preferências salvas.</Saved>
          <Button variant="primary" type="submit" disabled={update.isPending}>
            {update.isPending ? "Salvando…" : "Salvar preferências"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Monta o .zip no navegador (JSON e CSVs vindos da API) e baixa. */
function downloadZip(filename: string, files: { path: string; content: string }[]) {
  const zip = zipSync(Object.fromEntries(files.map((f) => [f.path, strToU8(f.content)])));
  const url = URL.createObjectURL(new Blob([zip as Uint8Array<ArrayBuffer>], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ExportCard({ email, hasPassword }: { email: string; hasPassword: boolean }) {
  const [dialog, setDialog] = useState<"exportar" | "entrar" | null>(null);
  /** Fecha só o próprio diálogo: ao ser trocado por "Entre de novo", o anterior avisa que fechou depois da troca. */
  const close = (which: typeof dialog) => () => setDialog((current) => (current === which ? null : current));
  const recent = useRecentExports();
  const exports = recent.data ?? [];
  return (
    <Card>
      <CardHeader title="Exportar dados" description="Uma cópia completa dos seus dados, para guardar ou levar para outro sistema." />
      <div className="flex flex-col gap-2">
        <p className="type-body-sm font-medium text-text">O que vai no arquivo</p>
        <ul className="grid list-disc gap-x-6 gap-y-2 pl-6 type-body-sm text-text-secondary sm:grid-cols-2">
          {EXPORT_CONTENTS.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
      <p className="type-body-sm text-text-secondary">
        Formato: CSV e JSON em arquivo compactado.
      </p>
      <div>
        <Button onClick={() => setDialog("exportar")}>
          <Download aria-hidden="true" className="size-4" />
          Exportar tudo
        </Button>
      </div>
      <div className="flex flex-col gap-2 border-t border-border pt-4">
        <p className="type-body-sm font-medium text-text">Exportações recentes</p>
        {recent.isPending ? (
          <p className="type-body-sm text-text-secondary">Carregando…</p>
        ) : recent.isError ? (
          <p className="type-body-sm text-text-secondary">Não foi possível carregar as exportações recentes.</p>
        ) : exports.length === 0 ? (
          <p className="type-body-sm text-text-secondary">Você ainda não exportou seus dados.</p>
        ) : (
          <ul className="flex flex-col gap-2 type-body-sm text-text-secondary">
            {exports.map((at) => (
              <li key={at.toISOString()} className="tabular-nums">
                {fmtDateFull(at)} às {fmtTime(at)}
              </li>
            ))}
          </ul>
        )}
      </div>
      {dialog === "exportar" && (
        <ExportDialog email={email} hasPassword={hasPassword} onClose={close("exportar")} onNeedsSignIn={() => setDialog("entrar")} />
      )}
      {dialog === "entrar" && (
        <SignInAgainDialog description="Para exportar, entre de novo. Depois, volte aqui e clique em Exportar tudo." onClose={close("entrar")} />
      )}
    </Card>
  );
}

type ExportDialogProps = { email: string; hasPassword: boolean; onClose: () => void; onNeedsSignIn: () => void };

/**
 * Com senha: confirma a senha (entra de novo) e exporta. Sem senha (conta Google): a API aceita se a
 * entrada for recente; se não for, pede para sair e entrar de novo.
 */
function ExportDialog({ email, hasPassword, onClose, onNeedsSignIn }: ExportDialogProps) {
  const toast = useToast();
  const exportAll = useExportAll();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (hasPassword && !passwordSchema.safeParse(password).success) {
      setError("Senha incorreta. Ela tem pelo menos 8 caracteres.");
      document.getElementById("export-password")?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (hasPassword && !(await confirmPassword(email, password))) {
        setError("Senha incorreta.");
        document.getElementById("export-password")?.focus();
        return;
      }
      const { filename, files } = await exportAll.mutateAsync();
      downloadZip(filename, files);
      onClose();
      toast(`Exportação gerada: ${filename}.`);
    } catch (e) {
      if (errorCode(e) === "PRECONDITION_FAILED") onNeedsSignIn();
      else setError("Não foi possível exportar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={hasPassword ? "Confirme sua senha" : "Exportar dados"}
      description={hasPassword ? "Por segurança, confirme sua senha para exportar os dados." : "Um arquivo .zip com todos os seus dados será baixado."}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form="export-form" disabled={busy}>
            {busy ? "Exportando…" : "Exportar"}
          </Button>
        </>
      }
    >
      <form
        id="export-form"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void confirm();
        }}
      >
        {hasPassword ? (
          <Field label="Senha" htmlFor="export-password" required error={error}>
            <Input
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
              }}
            />
          </Field>
        ) : (
          error && <Alert tone="danger">{error}</Alert>
        )}
      </form>
    </Dialog>
  );
}

function AccountCard() {
  const signOut = useSignOut();
  return (
    <Card>
      <CardHeader title="Conta" />
      <div className="flex flex-wrap gap-4 type-body-sm">
        <a href="/privacidade" className="font-medium text-primary hover:underline">
          Política de privacidade
        </a>
        <a href="/termos" className="font-medium text-primary hover:underline">
          Termos de uso
        </a>
      </div>
      <p className="type-body-sm text-text-secondary">
        Dúvidas, cobrança ou ajuda com a sua conta: escreva para{" "}
        <a href={`mailto:${SELLER.email}`} className="font-medium text-primary underline underline-offset-4">
          {SELLER.email}
        </a>
        .
      </p>
      <div>
        <Button
          onClick={() => void signOut()}
        >
          <LogOut aria-hidden="true" className="size-4" />
          Sair
        </Button>
      </div>
    </Card>
  );
}
