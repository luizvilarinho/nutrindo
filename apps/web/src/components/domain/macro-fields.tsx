"use client";

import { useId, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { fmtNumber } from "@/lib/format";
import {
  FAT_MIN_PCT,
  MACRO_KEYS,
  PROTEIN_MAX_GKG,
  PROTEIN_MIN_GKG,
  editMacro,
  macroPctSum,
  macrosForKcal,
  type MacroDraft,
  type MacroKey,
} from "@/lib/goal-macros";
import { NUTRIENT_LABELS } from "@/lib/nutrition";
import { parseDecimal } from "@/lib/validation";
import { MacroLabel } from "./macro-label";

type Unit = "g" | "pct";

const UNIT_TEXT: Record<Unit, string> = { g: "g", pct: "%" };
const UNIT_LABEL: Record<Unit, string> = { g: "em gramas", pct: "em % das kcal" };

/** Texto do campo: gramas inteiros e % com até 1 casa, vírgula decimal. */
function inputText(n: number, unit: Unit): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: unit === "g" ? 0 : 1, useGrouping: false }).format(n);
}

/** "35%", "34,9%". */
function fmtPct(n: number): string {
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(n)}%`;
}

type Props = {
  /** Meta de energia válida, ou `null`: os campos ficam desabilitados e as % se mantêm. */
  kcal: number | null;
  value: MacroDraft;
  onChange: (next: MacroDraft) => void;
  /** Peso para o g/kg da proteína (só leitura). */
  weightKg: number | null;
};

/**
 * Proteína, carboidrato e gordura em g e % das kcal da meta. Editar um valor redistribui
 * os outros para a soma fechar 100% (regras em `lib/goal-macros.ts`).
 */
export function MacroFields({ kcal, value, onChange, weightKg }: Props) {
  const [editing, setEditing] = useState<{ key: MacroKey; unit: Unit; text: string } | null>(null);
  const [limited, setLimited] = useState<MacroKey | null>(null);
  const id = useId();
  const macros = kcal != null ? macrosForKcal(value, kcal) : value.macros;
  const sum = macroPctSum(macros);

  function change(key: MacroKey, unit: Unit, text: string) {
    if (kcal == null) return;
    const parsed = parseDecimal(text);
    const r = editMacro(macros, kcal, key, parsed ?? 0, unit);
    onChange({ macros: r.macros, kcal });
    // Valor limitado: o campo já mostra o máximo.
    setEditing({ key, unit, text: r.limited ? inputText(r.macros[key][unit], unit) : text });
    setLimited(r.limited ? key : null);
  }

  function shownText(key: MacroKey, unit: Unit): string {
    if (editing && editing.key === key && editing.unit === unit) return editing.text;
    const v = macros[key];
    if (!v || (unit === "g" && kcal == null)) return "";
    return inputText(v[unit], unit);
  }

  function fieldError(key: MacroKey): string | null {
    if (!editing || editing.key !== key) return null;
    const n = parseDecimal(editing.text);
    return n == null || Number.isNaN(n) || n < 0 ? "Use um número maior ou igual a zero. Enquanto isso, conta como 0." : null;
  }

  const warnings: string[] = [];
  if (sum != null && sum !== 100) {
    const diff = fmtPct(Math.abs(Math.round((100 - sum) * 10) / 10));
    warnings.push(`As porcentagens somam ${fmtPct(sum)}. ${sum < 100 ? `Faltam ${diff}` : `Sobram ${diff}`}. Edite um macro para redistribuir.`);
  }
  const protein = macros.proteinG;
  if (weightKg && protein && kcal != null) {
    const gkg = protein.g / weightKg;
    if (gkg < PROTEIN_MIN_GKG) warnings.push("Proteína abaixo de 0,8 g/kg.");
    if (gkg > PROTEIN_MAX_GKG) warnings.push("Proteína acima de 2,2 g/kg.");
  }
  if (macros.fatG && macros.fatG.pct < FAT_MIN_PCT) warnings.push("Gordura abaixo de 15% das kcal.");
  const limitedText = limited ? `Valor limitado ao máximo disponível: ${NUTRIENT_LABELS[limited]} em ${fmtPct(macros[limited]?.pct ?? 0)}.` : "";

  return (
    <div className="flex flex-col gap-4 sm:max-w-[480px]">
      {kcal == null && (
        <p id={`${id}-hint`} className="type-body-sm text-text-secondary">
          Preencha uma meta de energia válida para definir os macronutrientes.
        </p>
      )}
      <ul className="flex flex-col gap-4">
        {MACRO_KEYS.map((k) => {
          const error = fieldError(k);
          const errorId = `${id}-${k}-error`;
          const gkg = k === "proteinG" && weightKg && protein && kcal != null ? protein.g / weightKg : null;
          return (
            <li key={k} className="flex flex-col gap-2">
              <div className="flex items-center gap-x-4">
                <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <MacroLabel macro={k} size="md" />
                  {gkg != null && <span className="type-caption tabular-nums text-text-tertiary">{fmtNumber(gkg, 1)} g/kg</span>}
                </span>
                {(["g", "pct"] as const).map((unit) => (
                  <label key={unit} className="flex shrink-0 items-center gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      name={`${k}-${unit}`}
                      aria-label={`${NUTRIENT_LABELS[k]} ${UNIT_LABEL[unit]}`}
                      aria-invalid={(error && editing?.unit === unit) || undefined}
                      aria-describedby={error && editing?.unit === unit ? errorId : kcal == null ? `${id}-hint` : undefined}
                      placeholder="0"
                      disabled={kcal == null}
                      value={shownText(k, unit)}
                      onChange={(e) => change(k, unit, e.target.value)}
                      onBlur={() => setEditing(null)}
                      className="h-12 w-16 rounded-sm border border-border-strong bg-surface px-2 text-right type-body-sm tabular-nums text-text placeholder:text-text-tertiary focus:border-primary disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-text-tertiary aria-[invalid=true]:border-danger sm:h-10 sm:w-20"
                    />
                    <span aria-hidden="true" className="w-4 type-body-sm text-text-secondary">
                      {UNIT_TEXT[unit]}
                    </span>
                  </label>
                ))}
              </div>
              {error && (
                <p id={errorId} className="type-body-sm text-danger">
                  {error}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="type-body-sm tabular-nums text-text-secondary">
        Soma: {sum != null ? fmtPct(sum) : "—"} das kcal da meta
      </p>
      {limitedText && <p className="type-body-sm text-warning-text">{limitedText}</p>}
      {/* Região viva sempre montada (vazia sem aviso), para o leitor de tela anunciar o limite. */}
      <p role="status" className="sr-only">
        {limitedText}
      </p>
      {warnings.length > 0 && (
        <div className="flex flex-col gap-2">
          {warnings.map((w) => (
            <Alert key={w} tone="warning">
              {w}
            </Alert>
          ))}
        </div>
      )}
    </div>
  );
}
