"use client";

import { Button } from "./button";
import { Dialog } from "./dialog";

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel: string;
  tone?: "danger" | "primary";
  onConfirm: () => void;
};

/** Confirmação simples com Cancelar e a ação (a ação também fecha o diálogo). */
export function ConfirmDialog({ open, onClose, title, description, confirmLabel, tone = "primary", onConfirm }: Props) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant={tone}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
