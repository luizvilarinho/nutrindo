import { randomBytes, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import {
  carePackageSchema,
  carePaymentSchema,
  careSessionSchema,
  chargeAmountSchema,
  defaultDescription,
  fmtCents,
  isOpenPackage,
  nextPackage,
  packageEditErrors,
  pixPayload,
  sortCareHistory,
  type CareEntry,
  type CarePackage,
  type CarePackageInput,
  type CarePaymentInput,
} from "@nutrindo/core";
import { schema, type CarePackageRow } from "@nutrindo/db";
import { and, eq, getTableColumns, isNull } from "drizzle-orm";
import { z } from "zod";
import { audit, type AuditAction, type AuditMetadata } from "../audit";
import { loadCarePackages } from "../care-data";
import type { DbExecutor } from "../db";
import { PAYMENT_KIND_TO_DB, PAYMENT_METHOD_TO_DB, SESSION_RESULT_TO_DB, toCarePackageValues, toDomainPixSettings, toPaymentEntry, toSessionEntry } from "../mappers/care";
import { assertOwnPatient, assertPatientPackage, lockOwnPatient } from "../ownership";
import { createTRPCRouter, nutritionistProcedure, publicProcedure } from "../trpc";

// Contratações, pagamentos, consultas e cobranças por Pix dos pacientes. O Nutrindo só registra.
//
// Toda gravação segue a mesma ordem: trava os dados do Pix (só na cobrança), trava o paciente conferindo o
// dono, reconhece o envio repetido pelo id, recalcula o saldo e aplica as regras, grava, invalida as cobranças
// quando o valor a receber muda e audita. Ordem das travas: `pix_settings` → `patients` → `care_*`.

const { careCharges, carePackages, carePayments, careSessions, patients, pixSettings, profiles } = schema;

const NO_BALANCE = "Esta contratação não tem mais consultas.";
const NOT_OPEN = "Esta contratação não está mais aberta.";
const STALE = "Esta contratação foi alterada em outro lugar. Feche esta janela e abra de novo para ver os dados atuais.";
const VOIDED = "Esta contratação foi anulada.";
const NOTHING_DUE = "Não há valor a receber nesta contratação.";

function badRequest(message: string): never {
  throw new TRPCError({ code: "BAD_REQUEST", message });
}

function notFound(message: string): never {
  throw new TRPCError({ code: "NOT_FOUND", message });
}

/** O id já existe com outros dados principais: o lançamento salvo não é o que a tela mandou agora. */
function assertSameEntry(same: boolean): void {
  if (!same) throw new TRPCError({ code: "CONFLICT", message: "Este lançamento já foi salvo com outros dados. Confira o histórico." });
}

function auditCare(
  tx: DbExecutor,
  nutritionistId: string,
  patientId: string,
  action: AuditAction,
  resourceType: "care_package" | "care_payment" | "care_session" | "care_charge",
  resourceId: string,
  metadata?: AuditMetadata,
): Promise<void> {
  return audit(tx, { actor: { userId: nutritionistId, area: "nutritionist" }, action, resourceType, resourceId, patientId, metadata });
}

/** Invalida o link de cobrança aberto da contratação. */
async function revokeCharges(tx: DbExecutor, packageId: string): Promise<void> {
  await tx
    .update(careCharges)
    .set({ revokedAt: new Date() })
    .where(and(eq(careCharges.packageId, packageId), isNull(careCharges.revokedAt)));
}

/** Falta receber pelo menos o valor cobrado e a contratação está aberta (o link também depende da revogação e da chave Pix). */
function canStillPay(pkg: CarePackage, amountCents: number): boolean {
  return isOpenPackage(pkg) && pkg.dueCents >= amountCents;
}

/** Pagamento já gravado com este id, se for do paciente; o de outro responde NOT_FOUND. */
async function findPayment(tx: DbExecutor, patientId: string, id: string) {
  const [saved] = await tx
    .select({ ...getTableColumns(carePayments), patientId: carePackages.patientId })
    .from(carePayments)
    .innerJoin(carePackages, eq(carePackages.id, carePayments.packageId))
    .where(eq(carePayments.id, id))
    .limit(1);
  if (saved && saved.patientId !== patientId) notFound("Pagamento não encontrado.");
  return saved;
}

async function insertPayment(tx: DbExecutor, nutritionistId: string, patientId: string, packageId: string, id: string, data: CarePaymentInput): Promise<void> {
  await tx.insert(carePayments).values({
    id,
    packageId,
    kind: PAYMENT_KIND_TO_DB[data.kind],
    amountCents: data.amountCents,
    paidOn: data.paidOn,
    method: PAYMENT_METHOD_TO_DB[data.method],
    note: data.note,
  });
  await auditCare(tx, nutritionistId, patientId, "care.payment_created", "care_payment", id, { kind: data.kind });
}

/** "Já recebi" ao contratar: só a forma e o id. O valor é sempre o total e o dia, o da contratação. */
const receivedSchema = z.object({ id: z.uuid(), method: carePaymentSchema.shape.method }).optional();
type Received = z.output<typeof receivedSchema>;

/** Descrição vazia vira o texto padrão. */
function withDescription(data: CarePackageInput): CarePackageInput {
  return { ...data, description: data.description || defaultDescription(data.kind, data.sessionCount) };
}

/** Colunas gravadas. */
function packageValues(data: CarePackageInput) {
  return toCarePackageValues(withDescription(data));
}

/** Grava a contratação e, se já foi recebida, o pagamento. Quem chama abre a transação: entram os dois ou nenhum. */
async function insertPackage(
  tx: DbExecutor,
  nutritionistId: string,
  patientId: string,
  id: string,
  data: CarePackageInput,
  received: Received,
): Promise<void> {
  if (received && data.priceCents === 0) badRequest(NOTHING_DUE);
  await tx.insert(carePackages).values({ id, patientId, ...packageValues(data) });
  await auditCare(tx, nutritionistId, patientId, "care.package_created", "care_package", id, { kind: data.kind });
  if (!received) return;
  // O id já usado em outra contratação não pode virar um segundo pagamento.
  assertSameEntry(!(await findPayment(tx, patientId, received.id)));
  await insertPayment(tx, nutritionistId, patientId, id, received.id, {
    kind: "pagamento",
    amountCents: data.priceCents,
    paidOn: data.contractedOn,
    method: received.method,
    note: "",
  });
}

/** Envio repetido de uma contratação: o que foi gravado precisa ser o que a tela mandou agora, com o pagamento (ou nenhum, nos dois). */
async function assertSamePackage(tx: DbExecutor, saved: CarePackageRow, data: CarePackageInput, received: Received): Promise<void> {
  assertSameEntry(Object.entries(packageValues(data)).every(([column, value]) => saved[column as keyof CarePackageRow] === value));
  const payments = await tx.select().from(carePayments).where(eq(carePayments.packageId, saved.id));
  assertSameEntry(
    received
      ? payments.some((p) => p.id === received.id && p.method === PAYMENT_METHOD_TO_DB[received.method] && p.amountCents === data.priceCents)
      : payments.length === 0,
  );
}

const packageInput = z.object({ patientId: z.uuid(), packageId: z.uuid() });

export const careRouter = createTRPCRouter({
  /** Contratações com saldo, histórico (com os anulados), cobranças abertas e a contratação sugerida para a próxima consulta. */
  byPatient: nutritionistProcedure.input(z.object({ patientId: z.uuid() })).query(async ({ ctx, input }) => {
    const { id } = await assertOwnPatient(ctx.db, ctx.nutritionistId, input.patientId);
    const [packagesById, paymentRows, sessionRows, chargeRows, [pix]] = await Promise.all([
      loadCarePackages(ctx.db, [id], { onlyOpen: false }),
      ctx.db
        .select(getTableColumns(carePayments))
        .from(carePayments)
        .innerJoin(carePackages, eq(carePackages.id, carePayments.packageId))
        .where(eq(carePackages.patientId, id)),
      ctx.db.select().from(careSessions).where(eq(careSessions.patientId, id)),
      ctx.db
        .select({ packageId: careCharges.packageId, amountCents: careCharges.amountCents, createdAt: careCharges.createdAt })
        .from(careCharges)
        .innerJoin(carePackages, eq(carePackages.id, careCharges.packageId))
        .where(and(eq(carePackages.patientId, id), isNull(careCharges.revokedAt))),
      ctx.db.select({ id: pixSettings.nutritionistId }).from(pixSettings).where(eq(pixSettings.nutritionistId, ctx.nutritionistId)).limit(1),
    ]);
    const packages = packagesById.get(id) ?? [];
    const contracted = packages.map(
      (p): CareEntry => ({ type: "contratacao", id: p.id, packageId: p.id, date: p.contractedOn, createdAt: p.createdAt, voidedAt: p.voidedAt }),
    );
    return {
      packages,
      history: sortCareHistory([...contracted, ...paymentRows.map(toPaymentEntry), ...sessionRows.map(toSessionEntry)]),
      nextPackageId: nextPackage(packages)?.id ?? null,
      hasPixKey: Boolean(pix),
      /** Links que ainda valem, no máximo um por contratação. O token não sai daqui. */
      openCharges: chargeRows
        .filter((c) => pix && packages.some((p) => p.id === c.packageId && canStillPay(p, c.amountCents)))
        .map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
    };
  }),

  /** `received`: o valor total já foi pago; a contratação e o pagamento entram juntos. */
  createPackage: nutritionistProcedure
    .input(z.object({ id: z.uuid(), patientId: z.uuid(), data: carePackageSchema, received: receivedSchema }))
    .mutation(async ({ ctx, input }) => {
      const { id, patientId, data, received } = input;
      await ctx.db.transaction(async (tx) => {
        await lockOwnPatient(tx, ctx.nutritionistId, patientId);
        const [saved] = await tx.select().from(carePackages).where(eq(carePackages.id, id)).limit(1);
        if (saved) {
          if (saved.patientId !== patientId) notFound("Contratação não encontrada.");
          return assertSamePackage(tx, saved, data, received);
        }
        await insertPackage(tx, ctx.nutritionistId, patientId, id, data, received);
      });
      return { id };
    }),

  /**
   * Corrige os dados da contratação, também concluída ou encerrada. Pagamentos e consultas não mudam, e os
   * novos dados precisam comportar os que já existem. Mudar o valor invalida o link de cobrança aberto.
   * `updatedAt`: o que a tela leu ao abrir; se a contratação mudou depois, salvar desfaria a outra alteração.
   */
  updatePackage: nutritionistProcedure.input(packageInput.extend({ data: carePackageSchema, updatedAt: z.iso.datetime() })).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      await lockOwnPatient(tx, ctx.nutritionistId, input.patientId);
      const pkg = await assertPatientPackage(tx, input.patientId, input.packageId);
      if (pkg.voidedAt) badRequest(VOIDED);
      const data = withDescription(input.data);
      const fields = (Object.keys(data) as (keyof CarePackageInput)[]).filter((field) => data[field] !== pkg[field]);
      if (fields.length === 0) return;
      if (input.updatedAt !== pkg.updatedAt) throw new TRPCError({ code: "CONFLICT", message: STALE });
      const [error] = Object.values(packageEditErrors(pkg, data));
      if (error) badRequest(error);
      await tx.update(carePackages).set(toCarePackageValues(data)).where(eq(carePackages.id, pkg.id));
      if (fields.includes("priceCents")) await revokeCharges(tx, pkg.id);
      await auditCare(tx, ctx.nutritionistId, input.patientId, "care.package_updated", "care_package", pkg.id, { fields: fields.join(",") });
    });
    return { ok: true as const };
  }),

  /** Desistência: sai do saldo e do valor a receber. Não reabre. */
  closePackage: nutritionistProcedure.input(packageInput).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      await lockOwnPatient(tx, ctx.nutritionistId, input.patientId);
      const pkg = await assertPatientPackage(tx, input.patientId, input.packageId);
      if (pkg.voidedAt) badRequest(VOIDED);
      if (pkg.closedAt) return;
      await tx.update(carePackages).set({ closedAt: new Date() }).where(eq(carePackages.id, pkg.id));
      await revokeCharges(tx, pkg.id);
      await auditCare(tx, ctx.nutritionistId, input.patientId, "care.package_closed", "care_package", pkg.id);
    });
    return { ok: true as const };
  }),

  /** Correção de erro: só sem lançamentos valendo. Continua no histórico. */
  voidPackage: nutritionistProcedure.input(packageInput).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      await lockOwnPatient(tx, ctx.nutritionistId, input.patientId);
      const pkg = await assertPatientPackage(tx, input.patientId, input.packageId);
      if (pkg.voidedAt) return;
      if (pkg.paidCents || pkg.refundedCents || pkg.usedSessions) badRequest("Anule antes os pagamentos e as consultas desta contratação.");
      await tx.update(carePackages).set({ voidedAt: new Date() }).where(eq(carePackages.id, pkg.id));
      await revokeCharges(tx, pkg.id);
      await auditCare(tx, ctx.nutritionistId, input.patientId, "care.package_voided", "care_package", pkg.id);
    });
    return { ok: true as const };
  }),

  /** Pagamento ou devolução, também em contratação encerrada (o dinheiro pode chegar depois). */
  addPayment: nutritionistProcedure
    .input(z.object({ id: z.uuid(), patientId: z.uuid(), packageId: z.uuid(), data: carePaymentSchema }))
    .mutation(async ({ ctx, input }) => {
      const { id, patientId, data } = input;
      await ctx.db.transaction(async (tx) => {
        await lockOwnPatient(tx, ctx.nutritionistId, patientId);
        const saved = await findPayment(tx, patientId, id);
        if (saved) {
          return assertSameEntry(
            saved.packageId === input.packageId &&
              saved.kind === PAYMENT_KIND_TO_DB[data.kind] &&
              saved.amountCents === data.amountCents &&
              saved.paidOn === data.paidOn &&
              saved.method === PAYMENT_METHOD_TO_DB[data.method] &&
              saved.note === data.note,
          );
        }
        const pkg = await assertPatientPackage(tx, patientId, input.packageId);
        if (pkg.voidedAt) badRequest(VOIDED);
        if (data.kind === "pagamento") {
          if (pkg.dueCents <= 0) badRequest(NOTHING_DUE);
          if (data.amountCents > pkg.dueCents) badRequest(`O pagamento não pode passar do que falta receber: ${fmtCents(pkg.dueCents)}.`);
        } else {
          const received = pkg.paidCents - pkg.refundedCents;
          if (received <= 0) badRequest("Não há pagamento para devolver nesta contratação.");
          if (data.amountCents > received) badRequest(`A devolução não pode passar do que foi recebido: ${fmtCents(received)}.`);
        }
        await insertPayment(tx, ctx.nutritionistId, patientId, pkg.id, id, data);
        // O paciente pode ter pago pelo link: ele deixa de valer para não ser pago de novo.
        if (data.kind === "pagamento") await revokeCharges(tx, pkg.id);
      });
      return { id };
    }),

  voidPayment: nutritionistProcedure.input(z.object({ patientId: z.uuid(), paymentId: z.uuid() })).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      await lockOwnPatient(tx, ctx.nutritionistId, input.patientId);
      const [row] = await tx
        .select(getTableColumns(carePayments))
        .from(carePayments)
        .innerJoin(carePackages, eq(carePackages.id, carePayments.packageId))
        .where(and(eq(carePayments.id, input.paymentId), eq(carePackages.patientId, input.patientId)))
        .limit(1);
      if (!row) notFound("Pagamento não encontrado.");
      if (row.voidedAt) return;
      const pkg = await assertPatientPackage(tx, input.patientId, row.packageId);
      const { kind } = toPaymentEntry(row);
      if (kind === "pagamento" && pkg.refundedCents > pkg.paidCents - row.amountCents) badRequest("Anule antes a devolução feita sobre este pagamento.");
      if (kind === "devolucao" && pkg.dueCents < row.amountCents) badRequest("Sem esta devolução, o recebido passaria do valor da contratação. Anule antes um pagamento ou corrija o valor.");
      await tx.update(carePayments).set({ voidedAt: new Date() }).where(eq(carePayments.id, row.id));
      // Sem a devolução, falta receber menos: o link aberto poderia cobrar a mais.
      if (kind === "devolucao") await revokeCharges(tx, pkg.id);
      await auditCare(tx, ctx.nutritionistId, input.patientId, "care.payment_voided", "care_payment", row.id, { kind });
    });
    return { ok: true as const };
  }),

  /**
   * Consulta realizada ou falta. `use`: desconta de uma contratação, cria uma nova já descontando, ou nenhuma
   * (cortesia, ou falta que não desconta). Na nova, `received` registra também o pagamento do total.
   */
  addSession: nutritionistProcedure
    .input(
      z.object({
        id: z.uuid(),
        patientId: z.uuid(),
        data: careSessionSchema,
        use: z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("pacote"), packageId: z.uuid() }),
          z.object({ kind: z.literal("nova"), data: carePackageSchema, received: receivedSchema }),
          z.object({ kind: z.literal("nenhuma") }),
        ]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { id, patientId, data, use } = input;
      const outcome = SESSION_RESULT_TO_DB[data.result];
      await ctx.db.transaction(async (tx) => {
        await lockOwnPatient(tx, ctx.nutritionistId, patientId);
        const [saved] = await tx.select().from(careSessions).where(eq(careSessions.id, id)).limit(1);
        if (saved) {
          if (saved.patientId !== patientId) notFound("Consulta não encontrada.");
          assertSameEntry(
            saved.occurredOn === data.date &&
              saved.outcome === outcome &&
              (use.kind === "pacote" ? saved.packageId === use.packageId : (saved.packageId !== null) === (use.kind === "nova")),
          );
          if (use.kind === "nova" && saved.packageId) {
            const [pkg] = await tx.select().from(carePackages).where(eq(carePackages.id, saved.packageId));
            await assertSamePackage(tx, pkg!, use.data, use.received);
          }
          return;
        }
        let packageId: string | null = null;
        if (use.kind === "pacote") {
          const pkg = await assertPatientPackage(tx, patientId, use.packageId);
          if (!isOpenPackage(pkg)) badRequest(NOT_OPEN);
          if (pkg.remaining <= 0) badRequest(NO_BALANCE);
          packageId = pkg.id;
        } else if (use.kind === "nova") {
          if (use.data.usedBefore >= use.data.sessionCount) badRequest(NO_BALANCE);
          packageId = randomUUID();
          await insertPackage(tx, ctx.nutritionistId, patientId, packageId, use.data, use.received);
        }
        await tx.insert(careSessions).values({ id, patientId, packageId, occurredOn: data.date, outcome });
        await auditCare(tx, ctx.nutritionistId, patientId, "care.session_created", "care_session", id, {
          result: data.result,
          usesPackage: packageId !== null,
        });
      });
      return { id };
    }),

  /** Anula a consulta; se ela descontava, volta para o saldo. */
  voidSession: nutritionistProcedure.input(z.object({ patientId: z.uuid(), sessionId: z.uuid() })).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      await lockOwnPatient(tx, ctx.nutritionistId, input.patientId);
      const [row] = await tx
        .select()
        .from(careSessions)
        .where(and(eq(careSessions.id, input.sessionId), eq(careSessions.patientId, input.patientId)))
        .limit(1);
      if (!row) notFound("Consulta não encontrada.");
      if (row.voidedAt) return;
      await tx.update(careSessions).set({ voidedAt: new Date() }).where(eq(careSessions.id, row.id));
      await auditCare(tx, ctx.nutritionistId, input.patientId, "care.session_voided", "care_session", row.id);
    });
    return { ok: true as const };
  }),

  /** Cria o link de cobrança por Pix. O link anterior da mesma contratação deixa de valer. */
  createCharge: nutritionistProcedure
    .input(z.object({ id: z.uuid(), patientId: z.uuid(), packageId: z.uuid(), amountCents: chargeAmountSchema }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const { id, patientId, amountCents } = input;
        // Segura a chave até o commit: uma troca de chave ao mesmo tempo espera e invalida esta cobrança.
        const [pix] = await tx
          .select({ id: pixSettings.nutritionistId })
          .from(pixSettings)
          .where(eq(pixSettings.nutritionistId, ctx.nutritionistId))
          .for("share");
        await lockOwnPatient(tx, ctx.nutritionistId, patientId);
        const [saved] = await tx
          .select({ ...getTableColumns(careCharges), patientId: carePackages.patientId, description: carePackages.description })
          .from(careCharges)
          .innerJoin(carePackages, eq(carePackages.id, careCharges.packageId))
          .where(eq(careCharges.id, id))
          .limit(1);
        if (saved) {
          if (saved.patientId !== patientId) notFound("Cobrança não encontrada.");
          assertSameEntry(saved.packageId === input.packageId && saved.amountCents === amountCents && saved.revokedAt === null);
          return { token: saved.token, amountCents, description: saved.description };
        }
        const pkg = await assertPatientPackage(tx, patientId, input.packageId);
        if (!isOpenPackage(pkg)) badRequest(NOT_OPEN);
        if (pkg.dueCents <= 0) badRequest(NOTHING_DUE);
        if (amountCents > pkg.dueCents) badRequest(`A cobrança não pode passar do que falta receber: ${fmtCents(pkg.dueCents)}.`);
        if (!pix) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Cadastre sua chave Pix para cobrar." });
        await revokeCharges(tx, pkg.id);
        const token = randomBytes(32).toString("base64url");
        await tx.insert(careCharges).values({ id, packageId: pkg.id, token, txid: `NT${randomBytes(9).toString("hex").toUpperCase()}`, amountCents });
        await auditCare(tx, ctx.nutritionistId, patientId, "care.charge_created", "care_charge", id);
        return { token, amountCents, description: pkg.description };
      }),
    ),

  /**
   * Página pública de pagamento. O link vale enquanto a cobrança não foi revogada, a contratação está aberta,
   * falta receber pelo menos o valor cobrado e há chave Pix. Senão, só "invalido", sem dizer o motivo.
   * Nada do paciente sai daqui.
   */
  publicCharge: publicProcedure.input(z.object({ token: z.string().min(1).max(200) })).query(async ({ ctx, input }) => {
    const invalid = { state: "invalido" as const };
    const [row] = await ctx.db
      .select({ charge: careCharges, patientId: patients.id, nutritionistName: profiles.fullName, pix: pixSettings })
      .from(careCharges)
      .innerJoin(carePackages, eq(carePackages.id, careCharges.packageId))
      .innerJoin(patients, eq(patients.id, carePackages.patientId))
      .innerJoin(profiles, eq(profiles.id, patients.nutritionistId))
      .innerJoin(pixSettings, eq(pixSettings.nutritionistId, patients.nutritionistId))
      .where(and(eq(careCharges.token, input.token), isNull(careCharges.revokedAt)))
      .limit(1);
    if (!row) return invalid;
    const { charge } = row;
    const open = (await loadCarePackages(ctx.db, [row.patientId], { onlyOpen: true })).get(row.patientId) ?? [];
    const pkg = open.find((p) => p.id === charge.packageId);
    if (!pkg || !canStillPay(pkg, charge.amountCents)) return invalid;
    const { key, holderName, city } = toDomainPixSettings(row.pix);
    return {
      state: "valido" as const,
      nutritionistName: row.nutritionistName,
      /** O nome que vai no código Pix: é o que o paciente confere no banco. */
      holderName,
      description: pkg.description,
      amountCents: charge.amountCents,
      code: pixPayload({ key, description: pkg.description, holderName, city, amountCents: charge.amountCents, txid: charge.txid }),
    };
  }),
});
