"use client";

import { useEffect, useRef } from "react";
import { Segmented } from "@/components/ui/segmented";
import type { PlanDay } from "@nutrindo/core";

type Props = {
  /** De `planDays` ou `resolveDays` (que nunca trazem nome vazio). */
  days: PlanDay[];
  value: string | null;
  onChange: (dayId: string) => void;
};

/** Escolha da dieta num plano com duas ou mais. Os nomes que não cabem rolam na horizontal. */
export function DietTabs({ days, value, onChange }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);

  // Dieta escolhida fora da parte visível (nova, ou aberta por um atalho): rola só esta faixa.
  useEffect(() => {
    const box = boxRef.current;
    const on = box?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!box || !on) return;
    const [outer, inner] = [box.getBoundingClientRect(), on.getBoundingClientRect()];
    if (inner.left < outer.left) box.scrollLeft += inner.left - outer.left;
    else if (inner.right > outer.right) box.scrollLeft += inner.right - outer.right;
  }, [value, days.length]);

  return (
    <div ref={boxRef} className="max-w-full min-w-0 overflow-x-auto">
      <Segmented
        label="Dietas da semana"
        value={value ?? ""}
        onChange={onChange}
        options={days.map((d) => ({ value: d.id ?? "", label: d.name }))}
      />
    </div>
  );
}
