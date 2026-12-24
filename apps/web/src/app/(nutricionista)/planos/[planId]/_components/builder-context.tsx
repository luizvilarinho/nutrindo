"use client";

import { createContext, useContext } from "react";
import type { Food, GoalValues, Plan, RowPath } from "@nutrindo/core";

/** Pedido de "Nova medida…" (sem `measureId`), de conferência ou, com `editing`, de edição de uma medida existente. */
export type MeasureRequest = { foodId: string; measureId?: string; editing?: boolean; path: RowPath };

export type ConfirmRequest = { title: string; description: string; confirmLabel: string; onConfirm: () => void };

export type PublishResult = { ok: true; id: string } | { ok: false; errors: string[] };

export type BuilderCtx = {
  planId: string;
  readOnly: boolean;
  /** Dieta aberta; null quando o plano tem uma só. */
  dayId: string | null;
  selectDay: (dayId: string) => void;
  /** Alimentos do rascunho (e os escolhidos nesta sessão). */
  foods: Map<string, Food>;
  recent: Food[];
  nutritionistName: string;
  /** Guarda alimentos recém-escolhidos até a lista do servidor trazê-los. */
  rememberFoods: (foods: Food[]) => void;
  /** Aplica uma edição pura ao rascunho. */
  edit: (recipe: (plan: Plan) => Plan) => void;
  /** Edição que remove algo: mostra o aviso com "Desfazer" (volta as refeições e dietas de antes). */
  remove: (recipe: (plan: Plan) => Plan, message: string) => void;
  openMeasure: (request: MeasureRequest) => void;
  confirm: (request: ConfirmRequest) => void;
  saveMealAsTemplate: (mealId: string) => void;
  /** Grava o que estiver pendente. `false` = não gravou (conflito, sessão ou falha). */
  flush: () => Promise<boolean>;
  /** Mudança feita no servidor (medida): grava antes, executa e recarrega o rascunho. Avisa a falha. */
  measureChange: (change: () => Promise<unknown>) => Promise<boolean>;
  setGoal: (values: GoalValues | null) => Promise<boolean>;
  syncGoal: () => Promise<boolean>;
  /** `null` = não chegou a publicar (falha já avisada). */
  publish: (endsOn: string | null) => Promise<PublishResult | null>;
};

export const BuilderContext = createContext<BuilderCtx | null>(null);

export function useBuilder(): BuilderCtx {
  const ctx = useContext(BuilderContext);
  if (!ctx) throw new Error("useBuilder fora do construtor");
  return ctx;
}
