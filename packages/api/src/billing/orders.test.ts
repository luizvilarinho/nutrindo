import { describe, expect, it } from "vitest";
import { BillingGatewayError } from "./gateway";
import { declinedCard, pixDuration, toOrder, type OrderBody } from "./orders";

const processed: OrderBody = {
  id: "ORD01ABC",
  status: "processed",
  status_detail: "accredited",
  external_reference: "8f9a6c1e-2b3d-4e5f-8a9b-0c1d2e3f4a5b",
  total_amount: "85.00",
  country_code: "BRA",
  last_updated_date: "2026-12-11T15:00:00.000-03:00",
  transactions: { payments: [{ status_detail: "accredited", payment_method: { id: "master" } }] },
};

describe("toOrder", () => {
  it("lê a order aprovada: valor em reais, moeda pelo país e a data da última atualização", () => {
    expect(toOrder(processed)).toEqual({
      id: "ORD01ABC",
      status: "processed",
      statusDetail: "accredited",
      method: "master",
      externalReference: "8f9a6c1e-2b3d-4e5f-8a9b-0c1d2e3f4a5b",
      amount: 85,
      currency: "BRL",
      dateApproved: new Date("2026-12-11T18:00:00.000Z"),
    });
  });

  it("prefere a moeda informada; outro país sem moeda fica sem moeda; sem aprovação, sem data", () => {
    expect(toOrder({ ...processed, currency: "ARS" }).currency).toBe("ARS");
    expect(toOrder({ ...processed, country_code: "ARG" }).currency).toBeNull();
    expect(toOrder({ ...processed, status: "action_required" }).dateApproved).toBeNull();
  });

  it("valor ausente ou inválido fica nulo; o motivo do pagamento vale mais que o da order", () => {
    expect(toOrder({ ...processed, total_amount: undefined }).amount).toBeNull();
    expect(toOrder({ ...processed, total_amount: "abc" }).amount).toBeNull();
    expect(toOrder({ ...processed, status_detail: "failed", transactions: { payments: [{ status_detail: "insufficient_amount" }] } }).statusDetail).toBe(
      "insufficient_amount",
    );
    expect(toOrder({ ...processed, status_detail: "failed", transactions: undefined })).toMatchObject({ statusDetail: "failed", method: null });
  });

  it("sem id ou status, erro do gateway", () => {
    expect(() => toOrder({ ...processed, id: undefined })).toThrow(BillingGatewayError);
    expect(() => toOrder({ ...processed, status: undefined })).toThrow(BillingGatewayError);
  });
});

describe("declinedCard", () => {
  it("com a order no corpo do 402, devolve ela como recusada, com o motivo", () => {
    const body = { ...processed, status: "failed", transactions: { payments: [{ status_detail: "insufficient_amount", payment_method: { id: "visa" } }] } };
    expect(declinedCard(JSON.stringify({ data: body }))).toMatchObject({ id: "ORD01ABC", status: "failed", statusDetail: "insufficient_amount" });
  });

  it("sem a order, ou mensagem que não é JSON, só a recusa", () => {
    const decline = { id: null, status: "failed", statusDetail: null };
    expect(declinedCard(JSON.stringify({ errors: [{ code: "failed" }] }))).toEqual(decline);
    expect(declinedCard("Payment Required")).toEqual(decline);
    expect(declinedCard("null")).toEqual(decline);
  });
});

describe("pixDuration", () => {
  it("minutos inteiros que faltam até a validade, em ISO 8601", () => {
    const now = new Date("2026-12-11T15:00:00Z");
    expect(pixDuration(new Date("2026-12-11T16:00:00Z"), now)).toBe("PT60M");
    expect(pixDuration(new Date("2026-12-11T15:45:59Z"), now)).toBe("PT45M");
  });
});
