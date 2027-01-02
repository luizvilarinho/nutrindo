"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import type { MenuItem } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { useCare, useClosePackage, useVoidPackage, useVoidPayment, useVoidSession } from "@/lib/api/care";
import { errorMessage, isNotFound } from "@/lib/api/errors";
import { usePatient } from "@/lib/api/patients";
import { cn } from "@/lib/cn";
import { fmtCents, isOpenPackage, type CareEntry, type CarePackage } from "@nutrindo/core";
import { owedCents, receivedCents } from "../_lib/care";
import { EditPackageDialog, PackageDialog, PaymentDialog, SessionDialog } from "./care-dialogs";
import { CareHistory } from "./care-history";
import { CarePackageCard } from "./care-package-card";
import { ChargeDialog } from "./charge-dialog";
import { TabSkeleton } from "./tab-skeleton";

type OpenDialog =
  | { type: "contratacao" }
  | { type: "consulta"; pkg?: CarePackage }
  | { type: "pagamento" | "devolucao" | "cobranca" | "editar"; pkg: CarePackage }
  | { type: "lancamentos"; pkg: CarePackage }
  | { type: "confirmar"; title: string; description: string; confirmLabel: string; onConfirm: () => void };

/** Aba Consultas: contratações em andamento, com saldo e valor a receber, e o histórico. */
export function CareTab({ patientId }: { patientId: string }) {
  const query = useCare(patientId);
  const patient = usePatient(patientId).data?.patient;
  const toast = useToast();
  const closePackage = useClosePackage();
  const voidPackage = useVoidPackage();
  const voidPayment = useVoidPayment();
  const voidSession = useVoidSession();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);

  if (!query.data) {
    if (query.isPending) return <TabSkeleton />;
    // Paciente inexistente: o cabeçalho da página já avisa.
    return isNotFound(query.error) ? null : <ErrorState onRetry={() => query.refetch()} />;
  }

  const { packages, history, openCharges } = query.data;
  const chargeOf = (pkg: CarePackage) => openCharges.find((c) => c.packageId === pkg.id);
  const active = packages.filter((p) => p.state === "andamento");
  // Com saldo, o destaque é o botão do cartão, que é o caminho mais curto; sem saldo, o do alto.
  const hasBalance = active.some((p) => p.remaining > 0);
  const closeDialog = () => setDialog(null);
  const onError = (e: unknown) => toast(errorMessage(e, "Não foi possível salvar. Tente de novo."), "info");

  /** Editar, devolver, encerrar e anular: no menu do cartão e no da linha do histórico. */
  function moreActions(pkg: CarePackage): MenuItem[] {
    const ids = { patientId, packageId: pkg.id };
    const items: MenuItem[] = [{ label: "Editar contratação", onSelect: () => setDialog({ type: "editar", pkg }) }];
    const received = receivedCents(pkg) > 0;
    if (received) items.push({ label: "Registrar devolução", onSelect: () => setDialog({ type: "devolucao", pkg }) });
    const finished = pkg.state === "concluida";
    // Na concluída, só serve para devolver sem que o valor volte a contar como a receber.
    if (pkg.state === "andamento" || (finished && received)) {
      items.push({
        label: finished ? "Encerrar para devolver" : "Paciente desistiu",
        onSelect: () =>
          setDialog({
            type: "confirmar",
            title: finished ? "Encerrar esta contratação?" : "O paciente desistiu?",
            description: finished
              ? "Encerre se for devolver algum valor e registre a devolução depois. Assim, o que você devolver não volta como valor a receber. Não dá para reabrir."
              : "A contratação é encerrada: as consultas que restam deixam de valer e o valor em aberto sai do que falta receber. Se for devolver algum valor, registre a devolução depois de encerrar. Não dá para reabrir.",
            confirmLabel: "Encerrar contratação",
            onConfirm: () => closePackage.mutate(ids, { onSuccess: () => toast(received ? "Contratação encerrada. Para devolver, abra o menu dela no Histórico." : "Contratação encerrada."), onError }),
          }),
      });
    }
    const hasEntries = pkg.paidCents > 0 || pkg.refundedCents > 0 || pkg.usedSessions > 0;
    items.push({
      label: "Anular contratação",
      tone: "danger",
      onSelect: () =>
        setDialog(
          hasEntries
            ? { type: "lancamentos", pkg }
            : {
                type: "confirmar",
                title: "Anular esta contratação?",
                description: "Use se ela não deveria existir. Para corrigir valor, quantidade ou datas, use “Editar contratação”. Ela continua no histórico, marcada como anulada.",
                confirmLabel: "Anular",
                onConfirm: () => voidPackage.mutate(ids, { onSuccess: () => toast("Contratação anulada."), onError }),
              },
        ),
    });
    return items;
  }

  /** O que muda no saldo e no dinheiro ao anular a consulta. */
  function voidSessionText(pkg: CarePackage | undefined): string {
    if (!pkg || !isOpenPackage(pkg)) return "Ela continua no histórico, marcada como anulada.";
    if (pkg.kind === "pacote") return `Ela volta para o saldo de ${pkg.description}.`;
    return pkg.dueCents > 0
      ? `A contratação continua, com ${fmtCents(pkg.dueCents)} a receber. Se ela também foi um engano, anule a contratação depois.`
      : "A contratação continua, com a consulta a fazer.";
  }

  function historyActions(entry: CareEntry, pkg: CarePackage | undefined): MenuItem[] {
    if (entry.voidedAt) return [];
    if (entry.type === "contratacao") {
      if (!pkg) return [];
      const items: MenuItem[] = [];
      if (owedCents(pkg) > 0) items.push({ label: "Registrar pagamento", onSelect: () => setDialog({ type: "pagamento", pkg }) });
      if (isOpenPackage(pkg) && pkg.dueCents > 0) items.push({ label: "Cobrar no WhatsApp", onSelect: () => setDialog({ type: "cobranca", pkg }) });
      return [...items, ...moreActions(pkg)];
    }
    const confirm =
      entry.type === "consulta"
        ? {
            title: "Anular esta consulta?",
            description: `Para corrigir o dia ou o resultado, anule e registre de novo. ${voidSessionText(pkg)}`,
            onConfirm: () => voidSession.mutate({ patientId, sessionId: entry.id }, { onSuccess: () => toast("Consulta anulada."), onError }),
          }
        : {
            ...(entry.kind === "devolucao"
              ? { title: "Anular esta devolução?", description: "Para corrigir valor, dia ou forma, anule e registre de novo. O valor volta a contar como recebido." }
              : {
                  title: "Anular este pagamento?",
                  description: "Para corrigir valor, dia ou forma, anule e registre de novo. O valor volta para o que falta receber. Links de cobrança antigos não voltam a valer.",
                }),
            onConfirm: () =>
              voidPayment.mutate(
                { patientId, paymentId: entry.id },
                { onSuccess: () => toast(entry.kind === "devolucao" ? "Devolução anulada." : "Pagamento anulado."), onError },
              ),
          };
    return [{ label: "Corrigir ou anular", tone: "danger", onSelect: () => setDialog({ type: "confirmar", confirmLabel: "Anular", ...confirm }) }];
  }

  const newPackage = () => setDialog({ type: "contratacao" });
  const newSession = () => setDialog({ type: "consulta" });

  return (
    <div className="flex flex-col gap-6">
      {history.length === 0 ? (
        <Card>
          <EmptyState
            title="Nenhuma contratação ainda"
            description="Registre a consulta ou o pacote que o paciente contratou para saber quem pagou e quantas consultas faltam."
            actions={
              <>
                <Button variant="primary" onClick={newPackage}>
                  <Plus aria-hidden="true" className="size-4" />
                  Nova contratação
                </Button>
                <Button onClick={newSession}>Registrar consulta</Button>
              </>
            }
          />
        </Card>
      ) : (
        <>
          <section aria-labelledby="em-andamento" className="flex flex-col gap-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 id="em-andamento" className="type-h4">
                Em andamento
              </h2>
              <div className="flex flex-col gap-2 sm:flex-row-reverse">
                <Button variant={hasBalance ? "secondary" : "primary"} onClick={newSession}>
                  Registrar consulta
                </Button>
                <Button onClick={newPackage}>
                  <Plus aria-hidden="true" className="size-4" />
                  Nova contratação
                </Button>
              </div>
            </div>
            {active.length === 0 ? (
              <p className="type-body text-text-secondary">Nada em andamento. As contratações concluídas e encerradas ficam no Histórico.</p>
            ) : (
              <div className={cn("grid gap-4", active.length > 1 && "lg:grid-cols-2")}>
                {active.map((pkg) => (
                  <CarePackageCard
                    key={pkg.id}
                    pkg={pkg}
                    charge={chargeOf(pkg)}
                    menuItems={moreActions(pkg)}
                    onAttend={() => setDialog({ type: "consulta", pkg })}
                    onPay={() => setDialog({ type: "pagamento", pkg })}
                    onCharge={() => setDialog({ type: "cobranca", pkg })}
                  />
                ))}
              </div>
            )}
          </section>
          <CareHistory history={history} packages={packages} actionsFor={historyActions} />
        </>
      )}

      {dialog?.type === "contratacao" && <PackageDialog patientId={patientId} onClose={closeDialog} />}
      {dialog?.type === "editar" && <EditPackageDialog pkg={dialog.pkg} openCharge={chargeOf(dialog.pkg)?.amountCents} onClose={closeDialog} />}
      {dialog?.type === "consulta" && <SessionDialog patientId={patientId} packages={packages} only={dialog.pkg} history={history} onClose={closeDialog} />}
      {(dialog?.type === "pagamento" || dialog?.type === "devolucao") && (
        <PaymentDialog patientId={patientId} pkg={dialog.pkg} kind={dialog.type} onClose={closeDialog} />
      )}
      {dialog?.type === "cobranca" && patient && (
        <ChargeDialog
          patient={patient}
          pkg={dialog.pkg}
          hasPixKey={query.data.hasPixKey}
          openCharge={chargeOf(dialog.pkg)}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === "lancamentos" && (
        <Dialog
          open
          onClose={closeDialog}
          size="sm"
          title="Anule antes os lançamentos"
          description={`Esta contratação tem pagamentos ou consultas. Anule cada um no Histórico e depois volte aqui. Para corrigir valor, quantidade ou datas, use “Editar contratação”.${
            dialog.pkg.state === "andamento" ? " Se o paciente desistiu, use “Paciente desistiu”." : ""
          }`}
          footer={
            <Button variant="primary" onClick={closeDialog}>
              Entendi
            </Button>
          }
        />
      )}
      {dialog?.type === "confirmar" && (
        <ConfirmDialog
          open
          onClose={closeDialog}
          title={dialog.title}
          description={dialog.description}
          confirmLabel={dialog.confirmLabel}
          tone="danger"
          onConfirm={dialog.onConfirm}
        />
      )}
    </div>
  );
}
