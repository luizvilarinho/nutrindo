"use client";

import { Check, Minus, X, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CHECKIN_LABELS } from "@/components/domain/checkin-badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useSetCheckInNote, useUpsertCheckIn } from "@/lib/api/patient-area";
import { cn } from "@/lib/cn";
import type { CheckIn, CheckInStatus } from "@nutrindo/core";
import { mealQuestion } from "../_lib/patient-area";

const NOTE_MAX = 280;

const OPTIONS: { status: CheckInStatus; icon: LucideIcon }[] = [
  { status: "segui", icon: Check },
  { status: "parcial", icon: Minus },
  { status: "nao", icon: X },
];

type Props = {
  planId: string;
  mealId: string;
  mealName: string;
  /** Registro desta refeição no dia. */
  checkIn: CheckIn | undefined;
  /** Primeiro nome do nutricionista, para dizer quem lê o comentário. */
  nutritionistFirstName: string;
  /** Dia do registro ("AAAA-MM-DD"); sem ele, hoje. Usado no registro de dias anteriores. */
  date?: string;
};

/** Check-in de um toque: grava ao tocar, pode ser alterado e aceita um comentário curto. */
export function CheckInControl({ planId, mealId, mealName, checkIn, nutritionistFirstName, date }: Props) {
  const questionId = useId();
  const [editing, setEditing] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const [draft, setDraft] = useState("");
  const changeRef = useRef<HTMLButtonElement>(null);
  const commentRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"change" | "comment" | null>(null);
  const upsert = useUpsertCheckIn();
  const setNote = useSetCheckInNote();
  const toast = useToast();
  const onError = () => toast("Não foi possível salvar. Tente de novo.", "info");

  // Depois que os botões ou o formulário somem, devolve o foco para a ação correspondente.
  useEffect(() => {
    const target = focusNext.current === "change" ? changeRef.current : focusNext.current === "comment" ? commentRef.current : null;
    if (target) {
      target.focus();
      focusNext.current = null;
    }
  });

  const choose = (status: CheckInStatus) => {
    upsert.mutate({ planId, mealId, date, status }, { onError });
    setEditing(false);
    focusNext.current = "change";
  };

  const startComment = () => {
    setDraft(checkIn?.note ?? "");
    setCommenting(true);
  };

  const closeComment = () => {
    setCommenting(false);
    focusNext.current = "comment";
  };

  const saveComment = (e: FormEvent) => {
    e.preventDefault();
    if (checkIn) setNote.mutate({ id: checkIn.id, note: draft.trim() }, { onError });
    closeComment();
  };

  // Sempre o primeiro filho do mesmo <div>, nos dois ramos: a região viva continua montada e o aviso é lido.
  const live = (
    <p aria-live="polite" className="sr-only">
      {checkIn ? `Registro salvo: ${CHECKIN_LABELS[checkIn.status]}.` : ""}
    </p>
  );

  if (!checkIn || editing) {
    return (
      <div className="flex flex-col gap-4">
        {live}
        <p id={questionId} className="type-body font-medium text-text">
          {mealQuestion(mealName)}
        </p>
        {/* Grupo estreito (celular de 375 px): ícone acima do texto, para "Em parte" e "Não segui" caberem inteiros. */}
        <div role="group" aria-labelledby={questionId} className="@container grid grid-cols-3 gap-2">
          {OPTIONS.map(({ status, icon: Icon }) => {
            const on = checkIn?.status === status;
            return (
              <button
                key={status}
                type="button"
                aria-pressed={on}
                onClick={() => choose(status)}
                className={cn(
                  "flex h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-sm border px-2 type-button transition-colors duration-150 ease-out @min-[22rem]:h-12 @min-[22rem]:flex-row @min-[22rem]:gap-2",
                  on
                    ? "border-primary bg-green-100 text-green-800"
                    : "border-border-strong bg-surface text-text hover:bg-surface-muted",
                )}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="max-w-full truncate">{CHECKIN_LABELS[status]}</span>
              </button>
            );
          })}
        </div>
        {editing && (
          <Button
            variant="ghost"
            className="self-start"
            onClick={() => {
              setEditing(false);
              focusNext.current = "change";
            }}
          >
            Manter como estava
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {live}
      {checkIn.note && !commenting && (
        <p className="rounded-sm bg-surface-muted px-4 py-2 type-body-sm break-words whitespace-pre-line text-text-secondary">
          Você anotou: “{checkIn.note}”
        </p>
      )}
      {commenting ? (
        <form onSubmit={saveComment} className="flex flex-col gap-4">
          <Field
            label="Seu comentário"
            hint={`${draft.length} de ${NOTE_MAX} caracteres. ${nutritionistFirstName} lê o que você escrever.`}
          >
            <Textarea
              rows={3}
              maxLength={NOTE_MAX}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ex.: troquei o pão por tapioca."
              autoFocus
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary">
              Salvar comentário
            </Button>
            <Button variant="ghost" onClick={closeComment}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button ref={changeRef} type="button" className={buttonClasses("ghost")} onClick={() => setEditing(true)}>
            Alterar registro
          </button>
          <button ref={commentRef} type="button" className={buttonClasses("ghost")} onClick={startComment}>
            {checkIn.note ? "Editar comentário" : "Adicionar um comentário"}
          </button>
        </div>
      )}
    </div>
  );
}
