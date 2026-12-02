"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { fmtQuantity } from "@/lib/format";
import { errorMessage } from "@/lib/api/errors";
import { useAddMeasure, useReviewMeasure, useUpdateMeasure } from "@/lib/api/foods";
import { type Food, MEASURE_NAME_TAKEN, measureNameTaken, parseDecimal, mapRow, withUnit } from "@nutrindo/core";
import type { MeasureRequest } from "./builder-context";
import { useBuilder } from "./builder-context";

const TEXTS = {
  nova: { title: "Nova medida caseira", description: "Vale para este alimento em todos os seus planos." },
  conferir: { title: "Conferir medida caseira", description: "Confirme ou corrija os gramas desta medida." },
  editar: {
    title: "Editar medida caseira",
    description: "Vale para este alimento em todos os rascunhos. Planos publicados não mudam.",
  },
};

function modeOf(request: MeasureRequest | null): keyof typeof TEXTS {
  if (!request?.measureId) return "nova";
  return request.editing ? "editar" : "conferir";
}

/** "Nova medida…" (cria no alimento e já seleciona), conferência de uma medida ainda não conferida ou edição de uma medida. */
export function MeasureDialog({ request, onClose }: { request: MeasureRequest | null; onClose: () => void }) {
  const mode = modeOf(request);
  return (
    <Dialog open={request !== null} onClose={onClose} size="sm" title={TEXTS[mode].title} description={TEXTS[mode].description}>
      {request && <MeasureForm key={`${request.foodId}-${request.measureId ?? "nova"}-${mode}`} request={request} onClose={onClose} />}
    </Dialog>
  );
}

function MeasureForm({ request, onClose }: { request: MeasureRequest; onClose: () => void }) {
  const { edit, foods, rememberFoods, measureChange } = useBuilder();
  const toast = useToast();
  const addMeasure = useAddMeasure();
  const updateMeasure = useUpdateMeasure();
  const reviewMeasure = useReviewMeasure();
  const [saving, setSaving] = useState(false);
  const food = foods.get(request.foodId);
  const existing = request.measureId ? food?.measures.find((m) => m.id === request.measureId) : undefined;
  // Nome e plural aparecem ao criar e ao editar; a conferência mexe só nos gramas.
  const named = !existing || request.editing;
  const [label, setLabel] = useState(request.editing ? (existing?.label ?? "") : "");
  const [plural, setPlural] = useState(request.editing ? (existing?.plural ?? "") : "");
  const [grams, setGrams] = useState(existing ? fmtQuantity(existing.grams) : "");
  const [errors, setErrors] = useState<{ label?: string; grams?: string }>({});

  if (!food) return <p className="type-body-sm text-text-secondary">Alimento não encontrado no catálogo.</p>;
  if (request.measureId && !existing) return <p className="type-body-sm text-text-secondary">Medida não encontrada neste alimento.</p>;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!food || saving) return;
    const g = parseDecimal(grams);
    const next: typeof errors = {};
    if (named && !label.trim()) next.label = "Informe o nome da medida, como fatia média";
    else if (named && measureNameTaken(food, label, existing?.id)) next.label = MEASURE_NAME_TAKEN;
    if (g == null || Number.isNaN(g) || g < 0.1 || g > 5000) next.grams = "Informe quantos gramas tem esta medida.";
    setErrors(next);
    if (Object.keys(next).length || g == null) return;
    setSaving(true);
    try {
      if (existing) {
        // Editar e conferir recalculam os rascunhos no servidor: o construtor grava antes e recarrega depois.
        const ok = await measureChange(() =>
          request.editing
            ? updateMeasure.mutateAsync({ id: existing.id, label: label.trim(), plural: plural.trim(), grams: g })
            : reviewMeasure.mutateAsync({ id: existing.id, grams: g }),
        );
        if (!ok) return;
        toast(request.editing ? "Medida atualizada." : "Medida conferida.");
      } else {
        const { id } = await addMeasure.mutateAsync({ foodId: food.id, label: label.trim(), plural: plural.trim(), grams: g });
        // A lista de alimentos ainda não tem a medida nova: monta o alimento atualizado para converter a unidade.
        const updated: Food = {
          ...food,
          measures: [...food.measures, { id, label: label.trim(), plural: plural.trim() || label.trim(), grams: g, source: "nutricionista", reviewed: true }],
        };
        rememberFoods([updated]);
        edit((p) => mapRow(p, request.path, (r) => withUnit(r, updated, id)));
        toast("Medida caseira criada.");
      }
      onClose();
    } catch (err) {
      const msg = errorMessage(err, "Não foi possível salvar a medida. Tente de novo.");
      if (msg === MEASURE_NAME_TAKEN) setErrors({ label: msg });
      else toast(msg, "info");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
      <p className="type-body-sm text-text-secondary">
        Alimento: <span className="font-medium text-text">{food.name}</span>
      </p>
      {!named && existing ? (
        <p className="type-body-sm text-text-secondary">
          Medida: <span className="font-medium text-text">{existing.label}</span>
          {existing.source === "pof" && " (referência da POF, ainda não conferida)"}
        </p>
      ) : (
        <>
          <Field label="Nome" required error={errors.label} hint="Exemplo: fatia média">
            <Input value={label} autoFocus onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <Field label="Plural" hint="Exemplo: fatias médias. Em branco, usa o nome.">
            <Input value={plural} onChange={(e) => setPlural(e.target.value)} />
          </Field>
        </>
      )}
      <Field label="Equivale a (g)" required error={errors.grams}>
        <Input inputMode="decimal" value={grams} autoFocus={!named} onChange={(e) => setGrams(e.target.value)} />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button onClick={onClose}>Cancelar</Button>
        <Button type="submit" variant="primary" disabled={saving}>
          {named ? "Salvar medida" : "Confirmar medida"}
        </Button>
      </div>
    </form>
  );
}
