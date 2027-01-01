// Contratações, pagamentos e consultas do seed de desenvolvimento, por nome do paciente da nutricionista principal.
// Sem sorteio nem ids locais: não muda o que os outros dados do cenário sorteiam.
import type { CareEntry, CarePackageFields, PixSettings } from "@nutrindo/core";
import type { DevPatient } from "./patients";
import type { SeedClock, SeedIds } from "./random";

export type DevCare = {
  packages: CarePackageFields[];
  payments: Extract<CareEntry, { type: "pagamento" }>[];
  sessions: (Extract<CareEntry, { type: "consulta" }> & { patientId: string })[];
};

/** Chave fictícia (exemplo do manual do Pix): não pagar. */
export const DEV_PIX: PixSettings = {
  keyType: "aleatoria",
  key: "123e4567-e12b-12d1-a456-426655440000",
  holderName: "Ana Ribeiro",
  city: "São Paulo",
};

export function buildCare(patients: DevPatient[], { clock, ids }: { clock: SeedClock; ids: Pick<SeedIds, "uuid"> }): DevCare {
  const care: DevCare = { packages: [], payments: [], sessions: [] };

  /** Contratação feita há `daysAgo` dias, com atalhos para os lançamentos dela. */
  function contract(name: string, daysAgo: number, sessionCount: number, priceCents: number, extra: Partial<CarePackageFields> = {}) {
    const patient = patients.find((p) => p.nutritionistKey === "nutri" && p.name === name);
    if (!patient) throw new Error(`Paciente do seed não encontrado: ${name}`);
    const single = sessionCount === 1;
    const id = ids.uuid();
    care.packages.push({
      id,
      patientId: patient.id,
      kind: single ? "avulsa" : "pacote",
      description: single ? "Consulta avulsa" : `Pacote de ${sessionCount} consultas`,
      sessionCount,
      usedBefore: 0,
      priceCents,
      contractedOn: clock.date(daysAgo),
      paymentDueOn: null,
      validUntil: null,
      createdAt: clock.at(daysAgo, "09:00"),
      updatedAt: clock.at(daysAgo, "09:00"),
      closedAt: null,
      voidedAt: null,
      ...extra,
    });
    return {
      pay: (day: number, amountCents: number, values: Partial<DevCare["payments"][number]> = {}) =>
        care.payments.push({
          type: "pagamento",
          id: ids.uuid(),
          packageId: id,
          date: clock.date(day),
          createdAt: clock.at(day, "10:00"),
          voidedAt: null,
          kind: "pagamento",
          amountCents,
          method: "pix",
          note: "",
          ...values,
        }),
      session: (day: number, values: Partial<DevCare["sessions"][number]> = {}) =>
        care.sessions.push({
          type: "consulta",
          id: ids.uuid(),
          patientId: patient.id,
          packageId: id,
          date: clock.date(day),
          createdAt: clock.at(day, "11:00"),
          voidedAt: null,
          result: "realizada",
          ...values,
        }),
    };
  }

  // Pacote em dia: restam 2 de 4.
  const marina = contract("Marina Costa", 45, 4, 60000);
  marina.pay(45, 60000);
  marina.session(40);
  marina.session(12);

  // Metade paga, vence em 7 dias; uma falta que não descontou.
  const lucas = contract("Lucas Ferreira", 20, 4, 60000, { paymentDueOn: clock.date(-7) });
  lucas.pay(20, 30000, { note: "Entrada" });
  lucas.session(18);
  lucas.session(4, { result: "falta", packageId: null });

  // Avulsa feita e não paga, vencida há 5 dias.
  contract("Carla Lima", 15, 1, 20000, { paymentDueOn: clock.date(5) }).session(15);

  // Pacote esgotado e pago.
  const joao = contract("João Souza", 90, 3, 45000);
  joao.pay(90, 45000, { method: "cartao" });
  for (const day of [88, 58, 28]) joao.session(day);

  // Pacote com saldo e validade vencida há 10 dias.
  const paulo = contract("Paulo Azevedo", 100, 4, 56000, { validUntil: clock.date(10) });
  paulo.pay(100, 56000, { method: "transferencia" });
  paulo.session(95);
  paulo.session(60);

  // Desistência com devolução, um pagamento lançado em dobro e anulado, e um pacote novo.
  const helenaOld = contract("Helena Prado", 80, 4, 60000, { closedAt: clock.at(30, "14:00") });
  helenaOld.pay(80, 60000);
  helenaOld.pay(80, 60000, { voidedAt: clock.at(79, "09:00") });
  helenaOld.session(75);
  helenaOld.session(50);
  helenaOld.pay(30, 30000, { kind: "devolucao", note: "Desistiu do pacote" });
  const helenaNew = contract("Helena Prado", 10, 4, 64000);
  helenaNew.pay(10, 64000);
  helenaNew.session(8);

  // Inativo com valor a receber.
  contract("Gustavo Ramos", 85, 1, 18000).session(85);

  return care;
}
