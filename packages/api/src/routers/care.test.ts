import { randomUUID } from "node:crypto";
import { addDays, APP_TIME_ZONE, todayIn, type CarePackageInput, type CarePaymentInput } from "@nutrindo/core";
import { schema, type Database } from "@nutrindo/db";
import { and, eq, like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { callerFor, closeTestDb, createCarePackage, createNutritionist, createPatient, hasDb, withCommitted, withRollback } from "../test/harness";

const { auditEvents, careCharges, carePackages, carePayments, careSessions } = schema;

const today = todayIn(APP_TIME_ZONE, new Date());
const PIX = { keyType: "aleatoria" as const, key: "123e4567-e12b-12d1-a456-426655440000", holderName: "Ana Ribeiro", city: "São Paulo" };
const PACKAGE: CarePackageInput = {
  kind: "pacote",
  description: "",
  sessionCount: 4,
  usedBefore: 0,
  priceCents: 60000,
  contractedOn: today,
  paymentDueOn: null,
  validUntil: null,
};
const SINGLE: CarePackageInput = { ...PACKAGE, kind: "avulsa", sessionCount: 1, priceCents: 20000 };
const DONE = { date: today, result: "realizada" as const };
const MISSED = { date: today, result: "falta" as const };

const badRequest = (message: string) => ({ code: "BAD_REQUEST", message });

/** Nutricionista com chave Pix, um paciente e atalhos das rotas já com o paciente e um id novo. */
async function setup(tx: Database, opts: { pix?: boolean; active?: boolean } = {}) {
  const nutri = await createNutritionist(tx, { fullName: "Ana Ribeiro" });
  const patient = await createPatient(tx, nutri.id, { name: "Marina Sigilosa", active: opts.active });
  const caller = callerFor(tx, nutri);
  if (opts.pix ?? true) await caller.pix.save(PIX);
  const { care } = caller;
  const patientId = patient.id;
  const pay = (packageId: string, amountCents: number, data: Partial<CarePaymentInput> = {}, id: string = randomUUID()) =>
    care.addPayment({ id, patientId, packageId, data: { kind: "pagamento", amountCents, paidOn: today, method: "pix", note: "", ...data } });
  return {
    nutri,
    caller,
    care,
    patientId,
    pay,
    create: async (data: Partial<CarePackageInput> = {}) => (await care.createPackage({ id: randomUUID(), patientId, data: { ...PACKAGE, ...data } })).id,
    /** Edita a partir do que está salvo agora; `updatedAt` simula uma tela desatualizada. */
    edit: async (packageId: string, data: Partial<CarePackageInput>, updatedAt?: string) => {
      const saved = (await care.byPatient({ patientId })).packages.find((p) => p.id === packageId);
      return care.updatePackage({ patientId, packageId, data: { ...PACKAGE, ...data }, updatedAt: updatedAt ?? saved?.updatedAt ?? new Date().toISOString() });
    },
    refund: (packageId: string, amountCents: number) => pay(packageId, amountCents, { kind: "devolucao" }),
    attend: (packageId: string, data: typeof DONE | typeof MISSED = DONE, id: string = randomUUID()) =>
      care.addSession({ id, patientId, data, use: { kind: "pacote", packageId } }),
    charge: (packageId: string, amountCents: number, id: string = randomUUID()) => care.createCharge({ id, patientId, packageId, amountCents }),
    get: async (packageId: string) => (await care.byPatient({ patientId })).packages.find((p) => p.id === packageId)!,
    stateOf: async (token: string) => (await callerFor(tx, null).care.publicCharge({ token })).state,
    events: () => tx.select().from(auditEvents).where(and(eq(auditEvents.actorUserId, nutri.id), like(auditEvents.action, "care.%"))).orderBy(auditEvents.id),
  };
}

describe.skipIf(!hasDb)("care", () => {
  afterAll(closeTestDb);

  describe("saldo", () => {
    it("ciclo de um pacote: usa, paga, esgota e conclui (E1 e E4)", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create();
        expect(await t.get(id)).toMatchObject({ kind: "pacote", description: "Pacote de 4 consultas", remaining: 4, dueCents: 60000, state: "andamento" });

        await t.pay(id, 30000);
        await t.attend(id);
        await t.attend(id, MISSED);
        expect(await t.get(id)).toMatchObject({ remaining: 2, dueCents: 30000, state: "andamento" });
        expect((await t.care.byPatient({ patientId: t.patientId })).nextPackageId).toBe(id);

        await t.pay(id, 30000, { method: "dinheiro", note: "em mãos" });
        await t.attend(id);
        await t.attend(id);
        expect(await t.get(id)).toMatchObject({ remaining: 0, dueCents: 0, state: "concluida" });

        const { history, nextPackageId, hasPixKey } = await t.care.byPatient({ patientId: t.patientId });
        expect(nextPackageId).toBeNull();
        expect(hasPixKey).toBe(true);
        expect(history).toHaveLength(7);
        expect(history.find((e) => e.type === "pagamento" && e.method === "dinheiro")).toMatchObject({ packageId: id, kind: "pagamento", amountCents: 30000, note: "em mãos", date: today });
      }));

    it("devolução, encerramento e o que ficou sem receber (E5, E6 e E7)", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const refunded = await t.create();
        await t.pay(refunded, 60000);
        await t.refund(refunded, 15000);
        expect(await t.get(refunded)).toMatchObject({ dueCents: 15000, state: "andamento" });
        await t.care.closePackage({ patientId: t.patientId, packageId: refunded });
        expect(await t.get(refunded)).toMatchObject({ state: "encerrada", unreceivedCents: 0 });

        const unpaid = await t.create();
        await t.pay(unpaid, 30000);
        await t.care.closePackage({ patientId: t.patientId, packageId: unpaid });
        expect(await t.get(unpaid)).toMatchObject({ state: "encerrada", unreceivedCents: 30000 });
        expect((await t.caller.patients.get({ id: t.patientId })).care).toEqual({ remaining: 0, total: null, dueCents: 0 });

        // O dinheiro pode chegar depois de encerrar.
        await t.pay(unpaid, 30000);
        expect(await t.get(unpaid)).toMatchObject({ unreceivedCents: 0 });
      }));

    it("devolução em contratação concluída: encerrada antes ou depois, nada fica a receber", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        for (const closeFirst of [true, false]) {
          const id = await t.create(SINGLE);
          await t.pay(id, 20000);
          await t.attend(id);
          expect(await t.get(id)).toMatchObject({ state: "concluida" });
          const close = () => t.care.closePackage({ patientId: t.patientId, packageId: id });
          if (closeFirst) await close();
          await t.refund(id, 5000);
          if (!closeFirst) await close();
          expect(await t.get(id)).toMatchObject({ state: "encerrada", refundedCents: 5000, unreceivedCents: 0 });
        }
        expect((await t.caller.patients.get({ id: t.patientId })).care).toEqual({ remaining: 0, total: null, dueCents: 0 });
      }));

    it("descrição própria fica; avulsa vazia vira o texto padrão", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        expect(await t.get(await t.create({ description: " Acompanhamento " }))).toMatchObject({ description: "Acompanhamento" });
        expect(await t.get(await t.create(SINGLE))).toMatchObject({ kind: "avulsa", description: "Consulta avulsa" });
      }));

    it("consulta com contratação nova grava as duas; cortesia e falta sem desconto ficam sem contratação", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        await t.care.addSession({ id: randomUUID(), patientId: t.patientId, data: DONE, use: { kind: "nova", data: SINGLE } });
        const { packages, history } = await t.care.byPatient({ patientId: t.patientId });
        expect(packages).toMatchObject([{ kind: "avulsa", remaining: 0, dueCents: 20000 }]);
        expect(history.find((e) => e.type === "consulta")).toMatchObject({ packageId: packages[0]!.id, result: "realizada" });

        await t.care.addSession({ id: randomUUID(), patientId: t.patientId, data: DONE, use: { kind: "nenhuma" } });
        await t.care.addSession({ id: randomUUID(), patientId: t.patientId, data: MISSED, use: { kind: "nenhuma" } });
        const free = (await t.care.byPatient({ patientId: t.patientId })).history.filter((e) => e.type === "consulta" && e.packageId === null);
        expect(free).toHaveLength(2);
      }));

    it("já recebido: contratação e pagamento do total, no dia da contratação, com auditoria dos dois", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const contractedOn = addDays(today, -3);
        for (const data of [{ ...SINGLE, contractedOn }, { ...PACKAGE, contractedOn }]) {
          const id = randomUUID();
          const received = { id: randomUUID(), method: "dinheiro" as const };
          await t.care.createPackage({ id, patientId, data, received });
          expect(await t.get(id)).toMatchObject({ paidCents: data.priceCents, dueCents: 0, remaining: data.sessionCount });
          const { history } = await t.care.byPatient({ patientId });
          expect(history.filter((e) => e.type === "pagamento" && e.packageId === id)).toMatchObject([
            { id: received.id, kind: "pagamento", amountCents: data.priceCents, method: "dinheiro", date: contractedOn, note: "" },
          ]);
        }
        expect((await t.events()).map((e) => [e.action, e.metadata])).toEqual([
          ["care.package_created", { kind: "avulsa" }],
          ["care.payment_created", { kind: "pagamento" }],
          ["care.package_created", { kind: "pacote" }],
          ["care.payment_created", { kind: "pagamento" }],
        ]);
      }));

    it("já recebido ao registrar a consulta: grava contratação, pagamento e consulta", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const received = { id: randomUUID(), method: "pix" as const };
        await t.care.addSession({ id: randomUUID(), patientId: t.patientId, data: DONE, use: { kind: "nova", data: SINGLE, received } });
        const { packages, history } = await t.care.byPatient({ patientId: t.patientId });
        expect(packages).toMatchObject([{ kind: "avulsa", remaining: 0, paidCents: 20000, dueCents: 0, state: "concluida" }]);
        expect(history.map((e) => e.type).sort()).toEqual(["consulta", "contratacao", "pagamento"]);
      }));

    it("sugere a contratação mais antiga com saldo", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        await t.create();
        const old = await t.create({ contractedOn: addDays(today, -90), validUntil: addDays(today, -10) });
        expect((await t.care.byPatient({ patientId: t.patientId })).nextPackageId).toBe(old);
      }));
  });

  describe("regras", () => {
    it("pagamento e devolução", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create();
        await expect(t.refund(id, 100)).rejects.toMatchObject(badRequest("Não há pagamento para devolver nesta contratação."));
        await expect(t.pay(id, 60001)).rejects.toMatchObject(badRequest("O pagamento não pode passar do que falta receber: R$ 600,00."));
        await t.pay(id, 30000);
        await expect(t.pay(id, 30001)).rejects.toMatchObject(badRequest("O pagamento não pode passar do que falta receber: R$ 300,00."));
        await expect(t.refund(id, 30001)).rejects.toMatchObject(badRequest("A devolução não pode passar do que foi recebido: R$ 300,00."));
        await t.pay(id, 30000);
        await expect(t.pay(id, 1)).rejects.toMatchObject(badRequest("Não há valor a receber nesta contratação."));

        const free = await t.create({ priceCents: 0 });
        await expect(t.pay(free, 1)).rejects.toMatchObject(badRequest("Não há valor a receber nesta contratação."));
        await t.care.voidPackage({ patientId: t.patientId, packageId: free });
        await expect(t.pay(free, 1)).rejects.toMatchObject(badRequest("Esta contratação foi anulada."));
        await expect(t.care.closePackage({ patientId: t.patientId, packageId: free })).rejects.toMatchObject(badRequest("Esta contratação foi anulada."));
      }));

    it("anular pagamento com devolução em cima e devolução com pagamento em cima", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const first = await t.create();
        const payment = await t.pay(first, 30000);
        const refund = await t.refund(first, 20000);
        await expect(t.care.voidPayment({ patientId, paymentId: payment.id })).rejects.toMatchObject(badRequest("Anule antes a devolução feita sobre este pagamento."));
        await t.care.voidPayment({ patientId, paymentId: refund.id });
        await t.care.voidPayment({ patientId, paymentId: payment.id });
        expect(await t.get(first)).toMatchObject({ paidCents: 0, refundedCents: 0, dueCents: 60000 });

        const second = await t.create();
        await t.pay(second, 60000);
        const back = await t.refund(second, 30000);
        const again = await t.pay(second, 30000);
        await expect(t.care.voidPayment({ patientId, paymentId: back.id })).rejects.toMatchObject(badRequest("Sem esta devolução, o recebido passaria do valor da contratação. Anule antes um pagamento ou corrija o valor."));
        await t.care.voidPayment({ patientId, paymentId: again.id });
        await t.care.voidPayment({ patientId, paymentId: back.id });
        expect(await t.get(second)).toMatchObject({ dueCents: 0 });
        await expect(t.care.voidPayment({ patientId, paymentId: randomUUID() })).rejects.toMatchObject({ code: "NOT_FOUND", message: "Pagamento não encontrado." });
      }));

    it("consulta sem saldo, em contratação fechada e nova já toda usada", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const noBalance = badRequest("Esta contratação não tem mais consultas.");
        const single = await t.create(SINGLE);
        const session = await t.attend(single);
        await expect(t.attend(single)).rejects.toMatchObject(noBalance);
        const full = { ...PACKAGE, usedBefore: 4 };
        await expect(t.care.addSession({ id: randomUUID(), patientId, data: DONE, use: { kind: "nova", data: full } })).rejects.toMatchObject(noBalance);

        // Anular a consulta devolve o saldo.
        await t.care.voidSession({ patientId, sessionId: session.id });
        expect(await t.get(single)).toMatchObject({ remaining: 1 });
        await expect(t.care.voidSession({ patientId, sessionId: randomUUID() })).rejects.toMatchObject({ code: "NOT_FOUND", message: "Consulta não encontrada." });

        await t.care.closePackage({ patientId, packageId: single });
        await expect(t.attend(single)).rejects.toMatchObject(badRequest("Esta contratação não está mais aberta."));
        await expect(t.charge(single, 100)).rejects.toMatchObject(badRequest("Esta contratação não está mais aberta."));
        await expect(t.attend(randomUUID())).rejects.toMatchObject({ code: "NOT_FOUND", message: "Contratação não encontrada." });
      }));

    it("editar: corrige os dados, recalcula o saldo e não mexe nos lançamentos", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create({ priceCents: 23000 });
        await t.pay(id, 20000);
        await t.attend(id);
        const edit = (data: Partial<CarePackageInput>) => t.edit(id, data);

        await edit({ priceCents: 32000, sessionCount: 3, validUntil: addDays(today, 90) });
        expect(await t.get(id)).toMatchObject({
          description: "Pacote de 3 consultas",
          priceCents: 32000,
          validUntil: addDays(today, 90),
          paidCents: 20000,
          dueCents: 12000,
          remaining: 2,
        });
        // Salvar sem mudar nada não grava nem audita.
        await edit({ priceCents: 32000, sessionCount: 3, validUntil: addDays(today, 90) });
        const events = (await t.events()).filter((e) => e.action === "care.package_updated");
        expect(events.map((e) => e.metadata)).toEqual([{ fields: "description,sessionCount,priceCents,validUntil" }]);

        // Tipo errado: o pacote com uma consulta usada pode virar avulsa.
        await edit({ kind: "avulsa", sessionCount: 1, priceCents: 20000 });
        expect(await t.get(id)).toMatchObject({ kind: "avulsa", description: "Consulta avulsa", state: "concluida" });
      }));

    it("editar: não fica abaixo do recebido nem das consultas usadas; anulada não edita", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const id = await t.create();
        await t.pay(id, 30000);
        await t.refund(id, 10000);
        await t.attend(id);
        await t.attend(id);
        const edit = (data: Partial<CarePackageInput>, packageId = id) => t.edit(packageId, data);
        await expect(edit({ priceCents: 19999 })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("já recebido: R$") });
        await expect(edit({ usedBefore: 3 })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("menor que 5: 2 consultas registradas aqui e 3 de antes") });
        await expect(edit({ kind: "avulsa", sessionCount: 1 })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("menor que 2: 2 consultas registradas") });
        expect(await t.get(id)).toMatchObject({ priceCents: 60000, sessionCount: 4, usedBefore: 0 });
        await edit({ priceCents: 20000, sessionCount: 2 });
        expect(await t.get(id)).toMatchObject({ dueCents: 0, remaining: 0, state: "concluida" });

        // Encerrada também corrige, sem reabrir.
        await t.care.closePackage({ patientId, packageId: id });
        await edit({ priceCents: 35000 });
        expect(await t.get(id)).toMatchObject({ state: "encerrada", unreceivedCents: 5000 });

        const voided = await t.create();
        await t.care.voidPackage({ patientId, packageId: voided });
        await expect(edit({ priceCents: 1 }, voided)).rejects.toMatchObject(badRequest("Esta contratação foi anulada."));
        await expect(edit({}, randomUUID())).rejects.toMatchObject({ code: "NOT_FOUND", message: "Contratação não encontrada." });
      }));

    it("editar o valor invalida o link de cobrança; outros dados não", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create();
        const { token } = await t.charge(id, 60000);
        const edit = (data: Partial<CarePackageInput>) => t.edit(id, data);
        await edit({ paymentDueOn: addDays(today, 5), description: "Acompanhamento" });
        expect(await t.stateOf(token)).toBe("valido");
        await edit({ priceCents: 70000 });
        expect(await t.stateOf(token)).toBe("invalido");
      }));

    it("editar com a tela desatualizada não desfaz a outra alteração", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create();
        const opened = (await t.get(id)).updatedAt;
        await t.edit(id, { priceCents: 69000 }, opened);
        const { token } = await t.charge(id, 69000);
        // Repetir o mesmo envio continua aceito.
        await t.edit(id, { priceCents: 69000 }, opened);
        await expect(t.edit(id, { paymentDueOn: addDays(today, 5) }, opened)).rejects.toMatchObject({
          code: "CONFLICT",
          message: expect.stringContaining("alterada em outro lugar"),
        });
        expect(await t.get(id)).toMatchObject({ priceCents: 69000, paymentDueOn: null });
        expect(await t.stateOf(token)).toBe("valido");
      }));

    it("depois de baixar o valor, anular a devolução exige anular antes o pagamento", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const id = await t.create();
        const payment = await t.pay(id, 60000);
        const refund = await t.refund(id, 20000);
        await t.edit(id, { priceCents: 40000 });
        const voidPayment = (paymentId: string) => t.care.voidPayment({ patientId, paymentId });
        await expect(voidPayment(refund.id)).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("corrija o valor") });
        await expect(voidPayment(payment.id)).rejects.toMatchObject(badRequest("Anule antes a devolução feita sobre este pagamento."));
        await t.edit(id, { priceCents: 60000 });
        await voidPayment(refund.id);
        await voidPayment(payment.id);
        expect(await t.get(id)).toMatchObject({ dueCents: 60000, paidCents: 0, refundedCents: 0 });
      }));

    it("anular contratação só sem lançamentos valendo", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const id = await t.create();
        const payment = await t.pay(id, 100);
        const session = await t.attend(id);
        const refused = badRequest("Anule antes os pagamentos e as consultas desta contratação.");
        await expect(t.care.voidPackage({ patientId, packageId: id })).rejects.toMatchObject(refused);
        await t.care.voidPayment({ patientId, paymentId: payment.id });
        await expect(t.care.voidPackage({ patientId, packageId: id })).rejects.toMatchObject(refused);
        await t.care.voidSession({ patientId, sessionId: session.id });
        await t.care.voidPackage({ patientId, packageId: id });
        expect(await t.get(id)).toMatchObject({ state: "anulada" });
        const { history } = await t.care.byPatient({ patientId });
        expect(history).toHaveLength(3);
        expect(history.every((e) => e.voidedAt)).toBe(true);
      }));

    it("já recebido com valor zero é recusado e nada fica gravado", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const refused = badRequest("Não há valor a receber nesta contratação.");
        const received = { id: randomUUID(), method: "pix" as const };
        const data = { ...SINGLE, priceCents: 0 };
        await expect(t.care.createPackage({ id: randomUUID(), patientId, data, received })).rejects.toMatchObject(refused);
        await expect(t.care.addSession({ id: randomUUID(), patientId, data: DONE, use: { kind: "nova", data, received } })).rejects.toMatchObject(refused);
        expect((await t.care.byPatient({ patientId })).history).toEqual([]);
      }));

    it("falha no pagamento não deixa contratação nem consulta gravada", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        // Os dois ids já são de outro pagamento: um do mesmo paciente, um de outra nutricionista.
        const taken = await t.pay(await t.create(), 100);
        const other = await setup(tx);
        const foreign = await other.pay(await other.create(), 100);
        const before = (await t.care.byPatient({ patientId })).history;
        const audited = (await t.events()).length;
        const cases = [
          [taken.id, "CONFLICT"],
          [foreign.id, "NOT_FOUND"],
        ] as const;
        for (const [id, code] of cases) {
          const received = { id, method: "pix" as const };
          await expect(t.care.createPackage({ id: randomUUID(), patientId, data: PACKAGE, received })).rejects.toMatchObject({ code });
          await expect(t.care.addSession({ id: randomUUID(), patientId, data: DONE, use: { kind: "nova", data: SINGLE, received } })).rejects.toMatchObject({ code });
        }
        expect((await t.care.byPatient({ patientId })).history).toEqual(before);
        expect(await t.events()).toHaveLength(audited);
      }));

    it("cobrança: valor, nada a receber e sem chave", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create();
        await expect(t.charge(id, 60001)).rejects.toMatchObject(badRequest("A cobrança não pode passar do que falta receber: R$ 600,00."));
        await t.pay(id, 60000);
        await expect(t.charge(id, 1)).rejects.toMatchObject(badRequest("Não há valor a receber nesta contratação."));

        const noKey = await setup(tx, { pix: false });
        const other = await noKey.create();
        expect((await noKey.care.byPatient({ patientId: noKey.patientId })).hasPixKey).toBe(false);
        await expect(noKey.charge(other, 100)).rejects.toMatchObject({ code: "PRECONDITION_FAILED", message: "Cadastre sua chave Pix para cobrar." });
      }));
  });

  describe("envio repetido", () => {
    it("mesmo id: grava e audita uma vez; com outro valor, CONFLICT", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const id = randomUUID();
        for (let i = 0; i < 2; i++) await t.care.createPackage({ id, patientId, data: PACKAGE });
        const conflict = { code: "CONFLICT", message: "Este lançamento já foi salvo com outros dados. Confira o histórico." };
        await expect(t.care.createPackage({ id, patientId, data: { ...PACKAGE, priceCents: 1 } })).rejects.toMatchObject(conflict);

        const paymentId = randomUUID();
        for (let i = 0; i < 2; i++) await t.pay(id, 60000, {}, paymentId);
        await expect(t.pay(id, 500, {}, paymentId)).rejects.toMatchObject(conflict);

        const sessionId = randomUUID();
        for (let i = 0; i < 2; i++) await t.attend(id, DONE, sessionId);
        await expect(t.attend(id, MISSED, sessionId)).rejects.toMatchObject(conflict);
        await expect(t.care.addSession({ id: sessionId, patientId, data: DONE, use: { kind: "nenhuma" } })).rejects.toMatchObject(conflict);

        const newId = randomUUID();
        for (let i = 0; i < 2; i++) await t.care.addSession({ id: newId, patientId, data: DONE, use: { kind: "nova", data: SINGLE } });

        // Anular e encerrar também são repetíveis.
        for (let i = 0; i < 2; i++) await t.care.voidSession({ patientId, sessionId });
        for (let i = 0; i < 2; i++) await t.care.voidPayment({ patientId, paymentId });
        for (let i = 0; i < 2; i++) await t.care.closePackage({ patientId, packageId: id });
        for (let i = 0; i < 2; i++) await t.care.voidPackage({ patientId, packageId: id });

        expect((await t.care.byPatient({ patientId })).history).toHaveLength(5);
        expect((await t.events()).map((e) => e.action)).toEqual([
          "care.package_created",
          "care.payment_created",
          "care.session_created",
          "care.package_created",
          "care.session_created",
          "care.session_voided",
          "care.payment_voided",
          "care.package_closed",
          "care.package_voided",
        ]);
      }));

    it("repetir a criação depois de editar dá CONFLICT e mantém a edição", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const conflict = { code: "CONFLICT" };
        const id = randomUUID();
        const create = () => t.care.createPackage({ id, patientId, data: PACKAGE });
        await create();
        await t.edit(id, { priceCents: 69000 });
        await expect(create()).rejects.toMatchObject(conflict);
        expect(await t.get(id)).toMatchObject({ priceCents: 69000 });

        const sessionId = randomUUID();
        const attend = () => t.care.addSession({ id: sessionId, patientId, data: DONE, use: { kind: "nova", data: SINGLE } });
        await attend();
        const single = (await t.care.byPatient({ patientId })).packages.find((p) => p.kind === "avulsa")!;
        await t.edit(single.id, { ...SINGLE, priceCents: 25000 });
        await expect(attend()).rejects.toMatchObject(conflict);
        expect(await t.get(single.id)).toMatchObject({ priceCents: 25000 });
        expect((await t.care.byPatient({ patientId })).history).toHaveLength(3);
      }));

    it("já recebido: repetir igual não duplica; forma, id ou valor diferente, ou sem o pagamento, dá CONFLICT", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const conflict = { code: "CONFLICT" };
        const received = { id: randomUUID(), method: "pix" as const };
        const inSession = { id: randomUUID(), method: "pix" as const };
        const packageId = randomUUID();
        const sessionId = randomUUID();
        const create = (r?: typeof received | { id: string; method: "dinheiro" }) => t.care.createPackage({ id: packageId, patientId, data: PACKAGE, received: r });
        const attend = (r?: typeof received | { id: string; method: "dinheiro" }, data = SINGLE) =>
          t.care.addSession({ id: sessionId, patientId, data: DONE, use: { kind: "nova", data, received: r } });
        for (let i = 0; i < 2; i++) await create(received);
        for (let i = 0; i < 2; i++) await attend(inSession);

        await expect(create({ ...received, method: "dinheiro" })).rejects.toMatchObject(conflict);
        await expect(create({ ...received, id: randomUUID() })).rejects.toMatchObject(conflict);
        await expect(create()).rejects.toMatchObject(conflict);
        await expect(attend({ ...inSession, method: "dinheiro" })).rejects.toMatchObject(conflict);
        await expect(attend({ ...inSession, id: randomUUID() })).rejects.toMatchObject(conflict);
        await expect(attend(inSession, { ...SINGLE, priceCents: 100 })).rejects.toMatchObject(conflict);
        await expect(attend()).rejects.toMatchObject(conflict);

        // Salva sem pagamento e repetida com "já recebi": não finge que recebeu.
        const unpaid = await t.create();
        await expect(t.care.createPackage({ id: unpaid, patientId, data: PACKAGE, received: { ...received, id: randomUUID() } })).rejects.toMatchObject(conflict);

        const { history } = await t.care.byPatient({ patientId });
        expect(history.filter((e) => e.type === "pagamento")).toHaveLength(2);
        expect(await t.events()).toHaveLength(6);
      }));

    it("contratação com qualquer dado diferente dá CONFLICT, sozinha ou na consulta, com e sem pagamento", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const changes: Partial<CarePackageInput>[] = [
          { priceCents: 30000 },
          { sessionCount: 5 },
          { kind: "avulsa", sessionCount: 1 },
          { description: "Acompanhamento" },
          { usedBefore: 1 },
          { contractedOn: addDays(today, -1) },
          { paymentDueOn: today },
          { validUntil: today },
        ];
        for (const received of [undefined, { id: randomUUID(), method: "pix" as const }]) {
          const inSession = received && { ...received, id: randomUUID() };
          const packageId = randomUUID();
          const sessionId = randomUUID();
          const create = (data: CarePackageInput) => t.care.createPackage({ id: packageId, patientId, data, received });
          const attend = (data: CarePackageInput) =>
            t.care.addSession({ id: sessionId, patientId, data: DONE, use: { kind: "nova", data, received: inSession } });
          for (const send of [create, attend]) {
            for (let i = 0; i < 2; i++) await send(PACKAGE);
            for (const change of changes) {
              await expect(send({ ...PACKAGE, ...change }), JSON.stringify(change)).rejects.toMatchObject({ code: "CONFLICT" });
            }
          }
        }
        const { packages, history } = await t.care.byPatient({ patientId });
        expect(packages.map((p) => p.priceCents)).toEqual([60000, 60000, 60000, 60000]);
        expect(history).toHaveLength(8);
      }));

    it("pagamento com forma, dia ou observação diferente dá CONFLICT", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const packageId = await t.create();
        const id = randomUUID();
        const sent = { method: "dinheiro" as const, note: "em mãos" };
        for (let i = 0; i < 2; i++) await t.pay(packageId, 100, sent, id);
        for (const change of [{ method: "pix" as const }, { paidOn: addDays(today, -1) }, { note: "" }]) {
          await expect(t.pay(packageId, 100, { ...sent, ...change }, id), JSON.stringify(change)).rejects.toMatchObject({ code: "CONFLICT" });
        }
        expect(await t.get(packageId)).toMatchObject({ paidCents: 100 });
      }));

    it("id de outro paciente responde NOT_FOUND", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create();
        const payment = await t.pay(id, 100);
        const session = await t.attend(id);
        const chargeId = randomUUID();
        await t.charge(id, 100, chargeId);
        const other = (await createPatient(tx, t.nutri.id)).id;
        const own = await createCarePackage(tx, { id: other });
        const data = { kind: "pagamento" as const, amountCents: 100, paidOn: today, method: "pix" as const, note: "" };
        const notFound = { code: "NOT_FOUND" };
        await expect(t.care.createPackage({ id, patientId: other, data: PACKAGE })).rejects.toMatchObject(notFound);
        await expect(t.care.addPayment({ id: payment.id, patientId: other, packageId: own.id, data })).rejects.toMatchObject(notFound);
        await expect(t.care.addSession({ id: session.id, patientId: other, data: DONE, use: { kind: "nenhuma" } })).rejects.toMatchObject(notFound);
        await expect(t.care.createCharge({ id: chargeId, patientId: other, packageId: own.id, amountCents: 100 })).rejects.toMatchObject(notFound);
      }));

    it("cobrança repetida devolve o mesmo link; depois de revogada, CONFLICT", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create();
        const chargeId = randomUUID();
        const first = await t.charge(id, 30000, chargeId);
        expect(first).toMatchObject({ amountCents: 30000, description: "Pacote de 4 consultas" });
        expect(await t.charge(id, 30000, chargeId)).toEqual(first);
        await expect(t.charge(id, 20000, chargeId)).rejects.toMatchObject({ code: "CONFLICT" });
        await t.pay(id, 100);
        await expect(t.charge(id, 30000, chargeId)).rejects.toMatchObject({ code: "CONFLICT" });
      }));
  });

  describe("link de pagamento", () => {
    it("traz só o necessário, sem dados do paciente, e o código com o valor", () =>
      withRollback(async (tx) => {
        const t = await setup(tx, { active: false });
        const { token } = await t.charge(await t.create(), 30000);
        expect(token).toMatch(/^[\w-]{43}$/);
        const result = await callerFor(tx, null).care.publicCharge({ token });
        expect(Object.keys(result).sort()).toEqual(["amountCents", "code", "description", "holderName", "nutritionistName", "state"]);
        expect(result).toMatchObject({ state: "valido", nutritionistName: "Ana Ribeiro", description: "Pacote de 4 consultas", amountCents: 30000 });
        const code = result.state === "valido" ? result.code : "";
        expect(code).toContain(PIX.key);
        expect(code).toContain("5406300.00");
        expect(code).toMatch(/0520NT[0-9A-F]{18}6304[0-9A-F]{4}$/);
        const json = JSON.stringify(result);
        expect(json).not.toContain("Marina");
        expect(json).not.toContain(t.patientId);
        expect(json).not.toContain(token);
      }));

    it("mostra o nome de quem recebe, mesmo diferente do nome do perfil", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { token } = await t.charge(await t.create(), 100);
        await t.caller.pix.save({ ...PIX, holderName: "AR Nutrição Ltda" });
        const result = await callerFor(tx, null).care.publicCharge({ token });
        expect(result).toMatchObject({ nutritionistName: "Ana Ribeiro", holderName: "AR Nutrição Ltda" });
        expect(result.state === "valido" && result.code).toContain("AR Nutricao Ltda");
        expect(JSON.stringify(result)).not.toContain("Marina");
      }));

    it("a aba mostra data e valor do link que ainda vale, sem o token", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const open = async () => (await t.care.byPatient({ patientId: t.patientId })).openCharges;
        const id = await t.create();
        const other = await t.create();
        expect(await open()).toEqual([]);

        await t.charge(id, 30000);
        const { token } = await t.charge(id, 20000);
        expect(await open()).toEqual([{ packageId: id, amountCents: 20000, createdAt: expect.any(String) }]);
        expect(JSON.stringify(await t.care.byPatient({ patientId: t.patientId }))).not.toContain(token);

        // Valor a receber abaixo do cobrado, mesmo sem a revogação gravada.
        await tx.insert(carePayments).values({ id: randomUUID(), packageId: id, kind: "payment", amountCents: 50000, paidOn: today, method: "pix" });
        expect(await open()).toEqual([]);

        await t.charge(other, 100);
        expect(await open()).toMatchObject([{ packageId: other }]);
        await t.pay(other, 100);
        expect(await open()).toEqual([]);

        await t.charge(other, 100);
        await tx.update(carePackages).set({ closedAt: new Date() }).where(eq(carePackages.id, other));
        expect(await open()).toEqual([]);
        await tx.update(carePackages).set({ closedAt: null }).where(eq(carePackages.id, other));
        expect(await open()).toHaveLength(1);
        await tx.delete(schema.pixSettings).where(eq(schema.pixSettings.nutritionistId, t.nutri.id));
        expect(await open()).toEqual([]);
      }));

    it("token desconhecido responde só inválido", () =>
      withRollback(async (tx) => {
        expect(await callerFor(tx, null).care.publicCharge({ token: "nao-existe" })).toEqual({ state: "invalido" });
      }));

    it("pagamento registrado invalida, mesmo faltando valor, e anulá-lo não reativa", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create();
        const { token } = await t.charge(id, 30000);
        const payment = await t.pay(id, 10000);
        expect(await t.stateOf(token)).toBe("invalido");
        await t.care.voidPayment({ patientId: t.patientId, paymentId: payment.id });
        expect(await t.stateOf(token)).toBe("invalido");
      }));

    it("nova cobrança substitui a anterior; a de outra contratação continua", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create();
        const first = await t.charge(id, 30000);
        const elsewhere = await t.charge(await t.create(), 10000);
        const second = await t.charge(id, 20000);
        expect(await t.stateOf(first.token)).toBe("invalido");
        expect(await t.stateOf(second.token)).toBe("valido");
        expect(await t.stateOf(elsewhere.token)).toBe("valido");
      }));

    it("devolução não invalida; anular a devolução invalida", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create();
        await t.pay(id, 60000);
        const refund = await t.refund(id, 20000);
        const { token } = await t.charge(id, 20000);
        await t.refund(id, 10000);
        expect(await t.stateOf(token)).toBe("valido");
        await t.care.voidPayment({ patientId: t.patientId, paymentId: refund.id });
        expect(await t.stateOf(token)).toBe("invalido");
      }));

    it("encerrar, anular, trocar e remover a chave invalidam; mudar a cidade não", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const { patientId } = t;
        const [closed, voided, kept] = [await t.create(), await t.create(), await t.create()];
        const links = [await t.charge(closed, 100), await t.charge(voided, 100)];
        await t.care.closePackage({ patientId, packageId: closed });
        await t.care.voidPackage({ patientId, packageId: voided });
        for (const { token } of links) expect(await t.stateOf(token)).toBe("invalido");

        const first = await t.charge(kept, 100);
        await t.caller.pix.save({ ...PIX, city: "Santos" });
        expect(await t.stateOf(first.token)).toBe("valido");
        await t.caller.pix.save({ ...PIX, keyType: "email", key: "outra@exemplo.test" });
        expect(await t.stateOf(first.token)).toBe("invalido");
        const second = await t.charge(kept, 100);
        await t.caller.pix.remove();
        expect(await t.stateOf(second.token)).toBe("invalido");
      }));

    it("a leitura confere sozinha o valor, a situação e a chave, mesmo sem a revogação gravada", () =>
      withRollback(async (tx) => {
        const t = await setup(tx);
        const id = await t.create();
        const { token } = await t.charge(id, 60000);
        await tx.insert(carePayments).values({ id: randomUUID(), packageId: id, kind: "payment", amountCents: 1, paidOn: today, method: "pix" });
        expect(await t.stateOf(token)).toBe("invalido");
        await tx.delete(carePayments).where(eq(carePayments.packageId, id));
        expect(await t.stateOf(token)).toBe("valido");
        await tx.update(carePackages).set({ closedAt: new Date() }).where(eq(carePackages.id, id));
        expect(await t.stateOf(token)).toBe("invalido");
        await tx.update(carePackages).set({ closedAt: null }).where(eq(carePackages.id, id));
        await tx.delete(schema.pixSettings).where(eq(schema.pixSettings.nutritionistId, t.nutri.id));
        expect(await t.stateOf(token)).toBe("invalido");
      }));
  });

  it("auditoria sem valor, descrição, observação, nome nem token", () =>
    withRollback(async (tx) => {
      const t = await setup(tx);
      const id = await t.create({ description: "Texto reservado", priceCents: 98765 });
      const { token } = await t.charge(id, 54321);
      const payment = await t.pay(id, 12345, { note: "nota reservada" });
      await t.attend(id);
      await t.care.voidPayment({ patientId: t.patientId, paymentId: payment.id });
      const events = await t.events();
      expect(events.map((e) => [e.action, e.resourceType, e.metadata])).toEqual([
        ["care.package_created", "care_package", { kind: "pacote" }],
        ["care.charge_created", "care_charge", {}],
        ["care.payment_created", "care_payment", { kind: "pagamento" }],
        ["care.session_created", "care_session", { result: "realizada", usesPackage: true }],
        ["care.payment_voided", "care_payment", { kind: "pagamento" }],
      ]);
      expect(events.every((e) => e.patientId === t.patientId)).toBe(true);
      const json = JSON.stringify(events.map((e) => e.metadata));
      for (const secret of ["98765", "54321", "12345", "reservad", "Marina", token]) expect(json).not.toContain(secret);
    }));

  describe("ao mesmo tempo, em conexões diferentes", () => {
    const outcomes = async (calls: Promise<unknown>[]) => {
      const results = await Promise.allSettled(calls);
      return results.map((r) => (r.status === "fulfilled" ? "ok" : (r.reason as { code: string }).code)).sort();
    };

    it("duas consultas na última do pacote: só uma entra", () =>
      withCommitted(async (db, nutri) => {
        const patient = await createPatient(db, nutri.id);
        const pkg = await createCarePackage(db, patient, { sessions: 3 });
        const { care } = callerFor(db, nutri);
        const add = () => care.addSession({ id: randomUUID(), patientId: patient.id, data: DONE, use: { kind: "pacote", packageId: pkg.id } });
        expect(await outcomes([add(), add()])).toEqual(["BAD_REQUEST", "ok"]);
        expect(await db.select().from(careSessions).where(eq(careSessions.packageId, pkg.id))).toHaveLength(4);
      }));

    it("mesmo id ao mesmo tempo: as duas passam e fica uma linha", () =>
      withCommitted(async (db, nutri) => {
        const patient = await createPatient(db, nutri.id);
        const { care } = callerFor(db, nutri);
        const id = randomUUID();
        const add = () => care.addSession({ id, patientId: patient.id, data: DONE, use: { kind: "nova", data: SINGLE } });
        expect(await outcomes([add(), add()])).toEqual(["ok", "ok"]);
        expect(await db.select().from(careSessions).where(eq(careSessions.patientId, patient.id))).toHaveLength(1);
        expect(await db.select().from(carePackages).where(eq(carePackages.patientId, patient.id))).toHaveLength(1);
      }));

    it("contratação já recebida enviada duas vezes ao mesmo tempo: uma contratação e um pagamento", () =>
      withCommitted(async (db, nutri) => {
        const patient = await createPatient(db, nutri.id);
        const { care } = callerFor(db, nutri);
        const id = randomUUID();
        const received = { id: randomUUID(), method: "pix" as const };
        const add = () => care.createPackage({ id, patientId: patient.id, data: PACKAGE, received });
        expect(await outcomes([add(), add()])).toEqual(["ok", "ok"]);
        expect(await db.select().from(carePayments).where(eq(carePayments.packageId, id))).toHaveLength(1);
      }));

    it("dois pagamentos que passam do devido: só um entra", () =>
      withCommitted(async (db, nutri) => {
        const patient = await createPatient(db, nutri.id);
        const pkg = await createCarePackage(db, patient);
        const { care } = callerFor(db, nutri);
        const pay = () =>
          care.addPayment({
            id: randomUUID(),
            patientId: patient.id,
            packageId: pkg.id,
            data: { kind: "pagamento", amountCents: 40000, paidOn: today, method: "pix", note: "" },
          });
        expect(await outcomes([pay(), pay()])).toEqual(["BAD_REQUEST", "ok"]);
      }));

    it("cobrança e troca de chave: nenhum link aberto fica com a chave antiga", () =>
      withCommitted(async (db, nutri) => {
        const patient = await createPatient(db, nutri.id);
        const pkg = await createCarePackage(db, patient);
        const { care, pix } = callerFor(db, nutri);
        await pix.save(PIX);
        await Promise.all([
          care.createCharge({ id: randomUUID(), patientId: patient.id, packageId: pkg.id, amountCents: 100 }),
          pix.save({ ...PIX, keyType: "email", key: "outra@exemplo.test" }),
        ]);
        const [charge] = await db.select().from(careCharges).where(eq(careCharges.packageId, pkg.id));
        const result = await callerFor(db, null).care.publicCharge({ token: charge!.token });
        if (result.state === "valido") expect(result.code).toContain("outra@exemplo.test");
        else expect(charge!.revokedAt).not.toBeNull();
      }));
  });
});
