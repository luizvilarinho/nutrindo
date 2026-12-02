"use client";

import { Download, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { fmtDateFull, fmtPhone, fmtTime } from "@/lib/format";
import { enterDemoAsNutritionist, exportAllData, signOut, updateNutritionist, updateSettings } from "@/lib/mock/actions";
import { resetDb, useDb } from "@/lib/mock/store";
import type { Nutritionist, Settings } from "@/lib/mock/types";
import { fieldErrors, nutritionistSchema, passwordSchema, settingsSchema } from "@/lib/validation";
import { PlanCard } from "./plan-card";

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
];

function Saved({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <p role="status" className="type-body-sm text-success">
      {show ? children : null}
    </p>
  );
}

/** Configurações: perfil, acompanhamento, exportação, dados da demonstração e conta. */
export function SettingsPage() {
  const db = useDb();
  // Recria os formulários depois de restaurar os dados da demonstração.
  const [resets, setResets] = useState(0);
  return (
    <PageContainer>
      <PageHeader title="Configurações" />
      <div className="flex w-full max-w-[880px] flex-col gap-6">
        <ProfileCard key={`perfil-${resets}`} nutritionist={db.nutritionist} />
        <PlanCard />
        <PreferencesCard key={`preferencias-${resets}`} settings={db.settings} />
        <ExportCard exports={db.exports} />
        <DemoCard onReset={() => setResets((n) => n + 1)} />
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

  function check(v: ProfileValues) {
    const r = nutritionistSchema.safeParse(v);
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
    const first = (["name", "crnRegion", "crnNumber", "email", "phone"] as const).find((k) => errs[k]);
    if (first || !data) {
      if (first) document.getElementById(`profile-${first}`)?.focus();
      return;
    }
    updateNutritionist(data);
    setSaved(true);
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
          <Field label="E-mail" htmlFor="profile-email" required error={errors.email} className="flex-1">
            <Input type="email" autoComplete="email" value={values.email} onChange={(e) => set("email", e.target.value)} />
          </Field>
          <Field label="Telefone (contato)" htmlFor="profile-phone" required error={errors.phone} className="flex-1">
            <Input type="tel" autoComplete="tel" value={values.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-4">
          <Saved show={saved}>Perfil salvo.</Saved>
          <Button variant="primary" type="submit">
            Salvar perfil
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
    updateSettings(data);
    setSaved(true);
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
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-4">
          <Saved show={saved}>Preferências salvas.</Saved>
          <Button variant="primary" type="submit">
            Salvar preferências
          </Button>
        </div>
      </form>
    </Card>
  );
}

function download(filename: string, json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ExportCard({ exports }: { exports: string[] }) {
  const [open, setOpen] = useState(false);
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
        Formato: CSV e JSON em arquivo compactado. Nesta demonstração o arquivo sai em JSON.
      </p>
      <div>
        <Button onClick={() => setOpen(true)}>
          <Download aria-hidden="true" className="size-4" />
          Exportar tudo
        </Button>
      </div>
      <div className="flex flex-col gap-2 border-t border-border pt-4">
        <p className="type-body-sm font-medium text-text">Exportações recentes</p>
        {exports.length === 0 ? (
          <p className="type-body-sm text-text-secondary">Você ainda não exportou seus dados.</p>
        ) : (
          <ul className="flex flex-col gap-2 type-body-sm text-text-secondary">
            {exports.slice(0, 5).map((at) => (
              <li key={at} className="tabular-nums">
                {fmtDateFull(at)} às {fmtTime(at)}
              </li>
            ))}
          </ul>
        )}
      </div>
      {open && <ExportDialog onClose={() => setOpen(false)} />}
    </Card>
  );
}

function ExportDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  function confirm() {
    if (!passwordSchema.safeParse(password).success) {
      setError("Senha incorreta. Ela tem pelo menos 8 caracteres.");
      document.getElementById("export-password")?.focus();
      return;
    }
    const { filename, json } = exportAllData();
    download(filename, json);
    onClose();
    toast(`Exportação gerada: ${filename}.`);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title="Confirme sua senha"
      description="Por segurança, confirme sua senha para exportar os dados."
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form="export-form">
            Exportar
          </Button>
        </>
      }
    >
      <form
        id="export-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          confirm();
        }}
      >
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
      </form>
    </Dialog>
  );
}

function DemoCard({ onReset }: { onReset: () => void }) {
  const [confirm, setConfirm] = useState<"demo" | "vazio" | null>(null);
  return (
    <Card>
      <CardHeader title="Dados da demonstração" description="Os dados ficam só neste navegador." />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button onClick={() => setConfirm("demo")}>Restaurar dados de exemplo</Button>
        <Button onClick={() => setConfirm("vazio")}>Começar com conta vazia</Button>
      </div>
      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        size="sm"
        title={confirm === "vazio" ? "Começar com conta vazia?" : "Restaurar dados de exemplo?"}
        description="Isso apaga as alterações feitas nesta demonstração."
        footer={
          <>
            <Button onClick={() => setConfirm(null)}>Cancelar</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm) {
                  resetDb(confirm);
                  enterDemoAsNutritionist();
                  onReset();
                }
                setConfirm(null);
              }}
            >
              {confirm === "vazio" ? "Limpar dados" : "Restaurar"}
            </Button>
          </>
        }
      />
    </Card>
  );
}

function AccountCard() {
  const router = useRouter();
  return (
    <Card>
      <CardHeader title="Conta" />
      <div className="flex flex-wrap gap-4 type-body-sm">
        <a href="#" className="font-medium text-primary hover:underline">
          Política de privacidade
        </a>
        <a href="#" className="font-medium text-primary hover:underline">
          Termos de uso
        </a>
      </div>
      <div>
        <Button
          onClick={() => {
            signOut();
            router.push("/entrar");
          }}
        >
          <LogOut aria-hidden="true" className="size-4" />
          Sair
        </Button>
      </div>
    </Card>
  );
}
