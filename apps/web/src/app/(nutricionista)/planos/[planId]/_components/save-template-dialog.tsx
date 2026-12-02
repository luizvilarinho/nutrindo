"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { normalize } from "@/lib/food-search";
import { saveTemplateFromMeal, saveTemplateFromPlan } from "@/lib/mock/actions";
import { useDb } from "@/lib/mock/store";
import type { Meal, Patient, Plan } from "@/lib/mock/types";
import { countFoods } from "../_lib/plan-edit";

type Props = {
  open: boolean;
  onClose: () => void;
  plan: Plan;
  patient: Patient | null;
  /** Refeição pré-selecionada (aberto pelo menu da refeição). */
  mealId: string | null;
};

export function SaveTemplateDialog(props: Props) {
  return props.open ? <SaveTemplateFlow {...props} /> : null;
}

type Mode = "plano" | "refeicao";

/** Nome sugerido; vazio quando o texto cita o paciente (modelos não guardam dado pessoal). */
function suggestedName(text: string, patient: Patient | null): string {
  const first = patient ? normalize(patient.name).split(" ")[0] : "";
  return first && normalize(text).split(" ").includes(first) ? "" : text;
}

function guidanceOf(meals: Meal[], generalNotes: string): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  if (generalNotes.trim()) out.push({ where: "Orientações gerais", text: generalNotes });
  for (const m of meals) {
    if (m.notes.trim()) out.push({ where: m.name, text: m.notes });
    m.options.forEach((o, i) => {
      if (o.notes.trim()) out.push({ where: `${m.name} · Opção ${i + 2}`, text: o.notes });
    });
  }
  return out;
}

function SaveTemplateFlow({ onClose, plan, patient, mealId: initialMeal }: Props) {
  const db = useDb();
  const [mode, setMode] = useState<Mode>(initialMeal ? "refeicao" : "plano");
  const [mealId, setMealId] = useState<string>(initialMeal ?? plan.meals[0]?.id ?? "");
  const meal = plan.meals.find((m) => m.id === mealId) ?? null;
  const [name, setName] = useState(() => suggestedName(initialMeal ? (meal?.name ?? "") : plan.title, patient));
  const [description, setDescription] = useState("");
  const [includeGuidance, setIncludeGuidance] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const meals = mode === "plano" ? plan.meals : meal ? [meal] : [];
  const foods = countFoods(meals);
  const guidance = guidanceOf(meals, mode === "plano" ? plan.generalNotes : "");
  const kind = mode === "plano" ? "plano" : "refeicao";
  const duplicate = name.trim() !== "" && db.templates.some((t) => t.kind === kind && normalize(t.name) === normalize(name));

  function changeMode(next: Mode) {
    setMode(next);
    setName(suggestedName(next === "plano" ? plan.title : (meal?.name ?? ""), patient));
  }

  function changeMeal(id: string) {
    setMealId(id);
    setName(suggestedName(plan.meals.find((m) => m.id === id)?.name ?? "", patient));
  }

  function save() {
    if (!name.trim()) {
      setError("Informe o nome do modelo");
      return;
    }
    const options = { name, description, includeGuidance };
    if (mode === "plano") saveTemplateFromPlan(plan.id, options);
    else if (meal) saveTemplateFromMeal(plan.id, meal.id, options);
    setSaved(true);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Salvar como modelo"
      description={saved ? undefined : "Modelos não guardam dados do paciente."}
      footer={
        saved ? (
          <Button onClick={onClose}>Fechar</Button>
        ) : (
          <>
            <Button onClick={onClose}>Cancelar</Button>
            <Button variant="primary" onClick={save} disabled={mode === "refeicao" && !meal}>
              Salvar modelo
            </Button>
          </>
        )
      }
    >
      {saved ? (
        <Alert tone="success" title="Modelo salvo" action={<Link href="/modelos" className="font-medium underline">Ver em Modelos</Link>}>
          Você continua no construtor.
        </Alert>
      ) : (
        <>
          <Segmented<Mode>
            label="O que salvar"
            value={mode}
            onChange={changeMode}
            full
            options={[
              { value: "plano", label: "Plano inteiro" },
              { value: "refeicao", label: "Uma refeição" },
            ]}
          />
          {mode === "refeicao" && (
            <Field label="Refeição">
              <Select value={mealId} onChange={(e) => changeMeal(e.target.value)}>
                {plan.meals.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.time})
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field
            label="Nome do modelo"
            required
            error={error}
            hint="Use um nome que você reconheça depois, como objetivo e calorias. Não use o nome do paciente."
          >
            <Input
              value={name}
              maxLength={80}
              onChange={(e) => {
                setName(e.target.value);
                if (error && e.target.value.trim()) setError(null);
              }}
            />
          </Field>
          {duplicate && <Alert tone="warning">Já existe um modelo com este nome.</Alert>}
          <Field label="Descrição (opcional)" hint={`${description.length}/140`}>
            <Textarea rows={2} maxLength={140} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>

          <div className="flex flex-col gap-2">
            <h3 className="type-body-sm font-medium text-text">O que será copiado</h3>
            <p className="type-body-sm text-text-secondary">
              {meals.length} {meals.length === 1 ? "refeição" : "refeições"}, {foods} {foods === 1 ? "alimento" : "alimentos"}, substituições e
              opções.
            </p>
            <Checkbox label="Incluir orientações em texto" checked={includeGuidance} onChange={(e) => setIncludeGuidance(e.target.checked)} />
            {includeGuidance &&
              (guidance.length > 0 ? (
                <>
                  <Alert tone="warning">Revise: orientações podem citar o paciente.</Alert>
                  <ul className="flex max-h-48 flex-col gap-2 overflow-y-auto rounded-sm border border-border p-2 type-body-sm">
                    {guidance.map((g) => (
                      <li key={g.where} className="flex flex-col">
                        <span className="type-caption text-text-tertiary">{g.where}</span>
                        <span className="break-words whitespace-pre-line text-text-secondary">{g.text}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="type-body-sm text-text-tertiary">Nenhuma orientação em texto para copiar.</p>
              ))}
            <p className="type-body-sm text-text-tertiary">A meta, o paciente e o histórico de publicação não vão para o modelo.</p>
          </div>
        </>
      )}
    </Dialog>
  );
}
