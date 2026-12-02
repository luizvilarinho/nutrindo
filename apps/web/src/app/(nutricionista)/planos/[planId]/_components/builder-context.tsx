"use client";

import { createContext, useContext } from "react";
import type { Food, Plan } from "@/lib/mock/types";
import type { RowPath } from "../_lib/plan-edit";

/** Pedido de "Nova medida…" (sem `measureId`), de conferência ou, com `editing`, de edição de uma medida existente. */
export type MeasureRequest = { foodId: string; measureId?: string; editing?: boolean; path: RowPath };

export type ConfirmRequest = { title: string; description: string; confirmLabel: string; onConfirm: () => void };

export type BuilderCtx = {
  planId: string;
  readOnly: boolean;
  foods: Map<string, Food>;
  allFoods: Food[];
  recent: Food[];
  /** Aplica uma edição pura ao rascunho. */
  edit: (recipe: (plan: Plan) => Plan) => void;
  /** Edição que remove algo: mostra o aviso com "Desfazer" (volta as refeições de antes). */
  remove: (recipe: (plan: Plan) => Plan, message: string) => void;
  openMeasure: (request: MeasureRequest) => void;
  confirm: (request: ConfirmRequest) => void;
  saveMealAsTemplate: (mealId: string) => void;
};

export const BuilderContext = createContext<BuilderCtx | null>(null);

export function useBuilder(): BuilderCtx {
  const ctx = useContext(BuilderContext);
  if (!ctx) throw new Error("useBuilder fora do construtor");
  return ctx;
}
