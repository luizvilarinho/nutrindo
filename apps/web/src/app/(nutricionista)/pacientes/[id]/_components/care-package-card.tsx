import { MessageCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { Meter } from "@/components/ui/meter";
import { fmtDateFull } from "@/lib/format";
import { fmtCents, type CarePackage } from "@nutrindo/core";
import { isPast, packageRemainingLabel, receivedCents } from "../_lib/care";

/** Link de cobrança que ainda vale. */
export type OpenCharge = { amountCents: number; createdAt: string };

type Props = {
  pkg: CarePackage;
  charge: OpenCharge | undefined;
  /** Ações menos comuns (editar, devolução, desistência, anular). */
  menuItems: MenuItem[];
  onAttend: () => void;
  onPay: () => void;
  onCharge: () => void;
};

/** Contratação em andamento: saldo de consultas, dinheiro, prazos e as ações do dia a dia. */
export function CarePackageCard({ pkg, charge, menuItems, onAttend, onPay, onCharge }: Props) {
  const due = pkg.dueCents > 0;
  const paymentDueOn = due ? pkg.paymentDueOn : null;
  const validUntil = pkg.remaining > 0 ? pkg.validUntil : null;
  const paymentLate = isPast(paymentDueOn);
  const expired = isPast(validUntil);
  const used = pkg.sessionCount - pkg.remaining;
  const dates = [
    paymentDueOn && !paymentLate && `Pagar até ${fmtDateFull(paymentDueOn)}`,
    validUntil && !expired && `Válido até ${fmtDateFull(validUntil)}`,
  ].filter(Boolean);

  return (
    <Card as="article" aria-label={pkg.description}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col">
          <h3 className="line-clamp-2 break-words type-body font-semibold text-text" title={pkg.description}>
            {pkg.description}
          </h3>
          <p className="type-body-sm tabular-nums text-text-secondary">
            Contratado em {fmtDateFull(pkg.contractedOn)}
            {pkg.priceCents > 0 && (
              <>
                {" · "}
                <span className="whitespace-nowrap">{fmtCents(pkg.priceCents)}</span>
              </>
            )}
          </p>
        </div>
        <Menu label={`Mais ações de ${pkg.description}`} items={menuItems} className="-mt-2 -mr-2 shrink-0" />
      </div>

      {pkg.sessionCount > 1 ? (
        <div className="flex flex-col gap-2">
          <p className="type-body font-medium tabular-nums text-text">{packageRemainingLabel(pkg)}</p>
          <Meter value={used} max={pkg.sessionCount} label={`Consultas usadas: ${used} de ${pkg.sessionCount}`} />
        </div>
      ) : (
        <p className="type-body font-medium text-text">{pkg.remaining > 0 ? "Consulta a fazer" : "Consulta feita"}</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {pkg.priceCents === 0 ? (
          <span className="type-body-sm text-text-secondary">Sem custo</span>
        ) : due ? (
          <span className="type-body-sm tabular-nums text-text">
            <span className="whitespace-nowrap">Pago {fmtCents(receivedCents(pkg))}</span> ·{" "}
            <span className="whitespace-nowrap">Falta receber {fmtCents(pkg.dueCents)}</span>
          </span>
        ) : (
          <Badge tone="success">Pago</Badge>
        )}
        {paymentLate && <Badge tone="warning">Pagamento venceu em {fmtDateFull(paymentDueOn)}</Badge>}
        {expired && <Badge tone="warning">Pacote venceu em {fmtDateFull(validUntil)}</Badge>}
      </div>
      {dates.length > 0 && <p className="type-body-sm tabular-nums text-text-secondary">{dates.join(" · ")}</p>}
      {charge && (
        <p className="type-body-sm tabular-nums text-text-secondary">
          Link de {fmtCents(charge.amountCents)} gerado em {fmtDateFull(charge.createdAt)}
        </p>
      )}

      {(pkg.remaining > 0 || due) && (
        <div className="mt-auto flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {pkg.remaining > 0 && (
            <Button variant="primary" onClick={onAttend}>
              Registrar consulta
            </Button>
          )}
          {due && (
            <>
              <Button onClick={onPay}>Registrar pagamento</Button>
              <Button onClick={onCharge}>
                <MessageCircle aria-hidden="true" className="size-4" />
                Cobrar no WhatsApp
              </Button>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
