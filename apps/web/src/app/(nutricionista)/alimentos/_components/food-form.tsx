"use client";

import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NotFoundState } from "@/components/domain/not-found-state";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { errorMessage, isNotFound } from "@/lib/api/errors";
import { useCreateOwnFood, useFood, useFoodOverview, useUpdateOwnFood } from "@/lib/api/foods";
import { fmtNutrient, plural } from "@/lib/format";
import { type Food, NUTRIENT_KEYS, type NutrientKey, fieldErrors, foodSchema, measureSchema, parseDecimal } from "@nutrindo/core";

type Values = Record<"name" | "group" | "referenceGrams" | NutrientKey, string>;
/** `id` existe nas medidas já salvas (edição): mantém a referência dos itens de plano. */
type MeasureRow = { key: number; id?: string; label: string; plural: string; grams: string };

const NUTRIENT_FIELDS: { key: NutrientKey; label: string; unit: string }[] = [
  { key: "kcal", label: "Energia", unit: "kcal" },
  { key: "proteinG", label: "Proteína", unit: "g" },
  { key: "carbsG", label: "Carboidrato", unit: "g" },
  { key: "fatG", label: "Gordura", unit: "g" },
  { key: "fiberG", label: "Fibra", unit: "g" },
];

/** Número para campo de texto, com vírgula e sem separador de milhar. */
function toField(n: number | null): string {
  if (n == null) return "";
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

function initialValues(food: Food | null, initialName: string): Values {
  if (!food) {
    return { name: initialName, group: "", referenceGrams: "100", kcal: "", proteinG: "", carbsG: "", fatG: "", fiberG: "" };
  }
  const ref = food.referenceGrams ?? 100;
  const atRef = (k: NutrientKey) => {
    const v = food.per100g[k];
    return toField(v == null ? null : (v * ref) / 100);
  };
  return {
    name: food.name,
    group: food.group ?? "",
    referenceGrams: toField(ref),
    kcal: atRef("kcal"),
    proteinG: atRef("proteinG"),
    carbsG: atRef("carbsG"),
    fatG: atRef("fatG"),
    fiberG: atRef("fiberG"),
  };
}

type Props = { foodId?: string; initialName?: string };

/** Página de cadastro (sem `foodId`) ou edição de alimento próprio. */
export function FoodFormPage({ foodId, initialName = "" }: Props) {
  const query = useFood(foodId ?? null);
  const overview = useFoodOverview();

  if (foodId && isNotFound(query.error)) {
    return (
      <PageContainer>
        <NotFoundState title="Alimento não encontrado" description="Ele pode ter sido excluído." backHref="/alimentos" backLabel="Voltar para Alimentos" />
      </PageContainer>
    );
  }
  if ((foodId && query.isPending) || overview.isPending) return <PageSkeleton />;
  if ((foodId && query.isError) || overview.isError) {
    return (
      <PageContainer>
        <Card>
          <ErrorState onRetry={() => (overview.isError ? overview.refetch() : query.refetch())} />
        </Card>
      </PageContainer>
    );
  }

  const food = foodId ? (query.data?.food ?? null) : null;
  const draftCount = foodId ? (query.data?.usage.plans.filter((p) => p.status === "rascunho").length ?? 0) : 0;
  const title = food ? "Editar alimento" : "Novo alimento próprio";
  const breadcrumb = food
    ? [{ label: "Alimentos", href: "/alimentos" }, { label: food.name, href: `/alimentos/${food.id}` }, { label: "Editar" }]
    : [{ label: "Alimentos", href: "/alimentos" }, { label: "Novo alimento" }];

  return (
    <PageContainer>
      <PageHeader title={title} breadcrumb={breadcrumb} />
      <div className="flex w-full max-w-[880px] flex-col gap-6">
        {food && food.source === "taco" ? (
          <Alert
            tone="info"
            title="Alimentos da TACO não podem ser editados"
            action={
              <Link href={`/alimentos/${food.id}`} className={buttonClasses("secondary", "sm")}>
                Voltar ao alimento
              </Link>
            }
          >
            Para usar valores diferentes, cadastre um alimento próprio. Medidas caseiras podem ser adicionadas na página do alimento.
          </Alert>
        ) : (
          <>
            {draftCount > 0 && (
              <Alert tone="info">
                Este alimento está em {plural(draftCount, "rascunho", "rascunhos")}: mudar os valores ou as medidas atualiza os totais deles. Planos
                publicados não mudam.
              </Alert>
            )}
            <FoodForm key={food?.id ?? "novo"} food={food} initialName={initialName} groups={overview.data.groups} />
          </>
        )}
      </div>
    </PageContainer>
  );
}

function FoodForm({ food, initialName, groups }: { food: Food | null; initialName: string; groups: string[] }) {
  const router = useRouter();
  const toast = useToast();
  const [values, setValues] = useState<Values>(() => initialValues(food, initialName));
  const [measures, setMeasures] = useState<MeasureRow[]>(() =>
    (food?.measures ?? []).map((m, i) => ({ key: i + 1, id: m.id, label: m.label, plural: m.plural, grams: toField(m.grams) })),
  );
  const [nextKey, setNextKey] = useState(() => (food?.measures.length ?? 0) + 1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const createFood = useCreateOwnFood();
  const updateFood = useUpdateOwnFood();
  const saving = createFood.isPending || updateFood.isPending;

  function validate(v: Values, ms: MeasureRow[]) {
    const out: Record<string, string> = {};
    const parsed = foodSchema.safeParse(v);
    if (!parsed.success) Object.assign(out, fieldErrors(parsed.error));
    const parsedMeasures = ms.map((m) => {
      const r = measureSchema.safeParse(m);
      if (!r.success) {
        for (const [field, msg] of Object.entries(fieldErrors(r.error))) out[`m${m.key}-${field}`] = msg;
        return null;
      }
      return r.data;
    });
    return { out, data: parsed.success ? parsed.data : null, parsedMeasures };
  }

  function set(field: keyof Values, value: string) {
    const next = { ...values, [field]: value };
    setValues(next);
    if (submitted) setErrors(validate(next, measures).out);
  }

  function setMeasure(key: number, field: "label" | "plural" | "grams", value: string) {
    const next = measures.map((m) => (m.key === key ? { ...m, [field]: value } : m));
    setMeasures(next);
    if (submitted) setErrors(validate(values, next).out);
  }

  function removeMeasure(key: number) {
    const next = measures.filter((m) => m.key !== key);
    setMeasures(next);
    if (submitted) setErrors(validate(values, next).out);
  }

  async function submit() {
    if (saving) return;
    setSubmitted(true);
    const { out, data, parsedMeasures } = validate(values, measures);
    setErrors(out);
    const order = ["name", "referenceGrams", ...NUTRIENT_KEYS, ...measures.flatMap((m) => [`m${m.key}-label`, `m${m.key}-grams`])];
    const first = order.find((k) => out[k]);
    if (first || !data) {
      if (first) document.getElementById(`food-${first}`)?.focus();
      return;
    }
    const measureInputs = measures.flatMap((row, i) => {
      const m = parsedMeasures[i];
      return m ? [{ ...m, id: row.id }] : [];
    });
    const input = { ...data, name: data.name.slice(0, 120), measures: measureInputs };
    try {
      const { id } = food ? await updateFood.mutateAsync({ id: food.id, data: input }) : await createFood.mutateAsync(input);
      router.push(`/alimentos/${id}`);
      toast("Alimento salvo.");
    } catch (e) {
      toast(errorMessage(e, "Não foi possível salvar. Tente de novo."), "info");
    }
  }

  const ref = parseDecimal(values.referenceGrams);
  const refOk = ref !== null && !Number.isNaN(ref) && ref > 0;
  const per100 = (k: NutrientKey) => {
    const v = parseDecimal(values[k]);
    return refOk && v !== null && !Number.isNaN(v) && v >= 0 ? (v * 100) / (ref as number) : null;
  };
  const anyNutrient = NUTRIENT_KEYS.some((k) => values[k].trim() !== "");
  const kcalEmpty = values.kcal.trim() === "";

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Card>
        <CardHeader title="Identificação" />
        <Field label="Nome" htmlFor="food-name" required error={errors.name}>
          <Input value={values.name} maxLength={120} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label="Grupo" htmlFor="food-group" hint="Opcional. Ajuda a filtrar no catálogo.">
          <Select value={values.group} onChange={(e) => set("group", e.target.value)}>
            <option value="">Sem grupo</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </Select>
        </Field>
      </Card>

      <Card>
        <CardHeader title="Valores nutricionais" description="Deixe em branco o que o rótulo não informa. Campo vazio não vira zero." />
        <Field
          label="Quantidade de referência (g)"
          htmlFor="food-referenceGrams"
          required
          error={errors.referenceGrams}
          hint="A porção do rótulo, como 30 g. Os valores abaixo são dessa quantidade."
          className="sm:max-w-64"
        >
          <Input inputMode="decimal" value={values.referenceGrams} onChange={(e) => set("referenceGrams", e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {NUTRIENT_FIELDS.map((n) => (
            <Field key={n.key} label={`${n.label} (${n.unit})`} htmlFor={`food-${n.key}`} error={errors[n.key]}>
              <Input inputMode="decimal" value={values[n.key]} onChange={(e) => set(n.key, e.target.value)} />
            </Field>
          ))}
        </div>
        {kcalEmpty && (submitted || anyNutrient) && (
          <Alert tone="warning">Sem energia, os totais dos planos com este alimento ficam parciais.</Alert>
        )}
        <div className="flex flex-col gap-2 rounded-sm bg-surface-muted px-4 py-4">
          <p className="type-body-sm font-medium text-text">Por 100 g</p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 type-body-sm sm:grid-cols-5">
            {NUTRIENT_FIELDS.map((n) => (
              <div key={n.key} className="flex flex-col">
                <dt className="text-text-secondary">{n.label}</dt>
                <dd className="tabular-nums text-text">
                  {fmtNutrient(per100(n.key), n.key === "kcal" ? 0 : 1)}
                  {per100(n.key) !== null && ` ${n.unit}`}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Medidas caseiras"
          description={
            food
              ? "Quantos gramas tem cada medida. Mudar os gramas recalcula os rascunhos que usam a medida; remover faz o item passar para gramas."
              : "Quantos gramas tem cada medida. A conversão pode ser revista depois."
          }
        />
        {measures.length === 0 && <p className="type-body-sm text-text-secondary">Nenhuma medida. Sem medida, o alimento entra nos planos em gramas.</p>}
        {measures.map((m, i) => (
          <fieldset key={m.key} className="flex flex-col gap-4 border-t border-border pt-4 first:border-t-0 first:pt-0 sm:flex-row sm:items-start">
            <legend className="sr-only">Medida {i + 1}</legend>
            <Field label="Nome (singular)" htmlFor={`food-m${m.key}-label`} required error={errors[`m${m.key}-label`]} className="flex-1">
              <Input placeholder="fatia média" value={m.label} onChange={(e) => setMeasure(m.key, "label", e.target.value)} />
            </Field>
            <Field label="Plural" htmlFor={`food-m${m.key}-plural`} className="flex-1">
              <Input placeholder="fatias médias" value={m.plural} onChange={(e) => setMeasure(m.key, "plural", e.target.value)} />
            </Field>
            <Field label="Gramas" htmlFor={`food-m${m.key}-grams`} required error={errors[`m${m.key}-grams`]} className="sm:w-32">
              <Input inputMode="decimal" value={m.grams} onChange={(e) => setMeasure(m.key, "grams", e.target.value)} />
            </Field>
            <Button variant="icon" aria-label={`Remover medida ${i + 1}`} className="self-end sm:mt-8" onClick={() => removeMeasure(m.key)}>
              <Trash2 aria-hidden="true" className="size-6" strokeWidth={1.5} />
            </Button>
          </fieldset>
        ))}
        <div>
          <Button
            variant="ghost"
            onClick={() => {
              setMeasures([...measures, { key: nextKey, label: "", plural: "", grams: "" }]);
              setNextKey(nextKey + 1);
            }}
          >
            <Plus aria-hidden="true" className="size-4" />
            Adicionar medida
          </Button>
        </div>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={food ? `/alimentos/${food.id}` : "/alimentos"} className={buttonClasses("secondary")}>
          Cancelar
        </Link>
        <Button variant="primary" type="submit" disabled={saving}>
          {saving ? "Salvando…" : food ? "Salvar alterações" : "Salvar alimento"}
        </Button>
      </div>
    </form>
  );
}
