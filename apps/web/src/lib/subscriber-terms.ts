import { MIN_PRORATION_AMOUNT, OVERDUE_GRACE_DAYS, PLAN_CHANGE_TTL_MINUTES, PLANS } from "@nutrindo/core";
import { CONTACT_TIER, fmtPrice } from "./billing/plans";
import { fmtNumber } from "./format";
import { SELLER } from "./legal";
import type { TermSection } from "./terms";

// Termos do assinante: o contrato entre o nutricionista e quem vende o Nutrindo. Preços, limites e prazos
// vêm de `packages/core/src/billing.ts`, então o texto acompanha a regra. Rascunho de produto: precisa de
// revisão jurídica. Mudou o sentido de alguma cláusula? Suba a versão e avise os assinantes antes.

export const SUBSCRIBER_TERMS_VERSION_LABEL = "Versão 1.0 · dezembro de 2026";

/** Dias de antecedência para avisar de reajuste de preço ou de mudança nestes termos. */
const NOTICE_DAYS = 30;

/** Prazo do direito de arrependimento (art. 49 do Código de Defesa do Consumidor). */
const WITHDRAWAL_DAYS = 7;

function planLine(plan: (typeof PLANS)[number]): string {
  const limit = `até ${fmtNumber(plan.maxPatients)} pacientes ativos`;
  return plan.monthlyPrice === 0 ? `${plan.name}: gratuita, ${limit}.` : `${plan.name}: ${fmtPrice(plan.monthlyPrice)} por mês, ${limit}.`;
}

export function subscriberTermSections(): TermSection[] {
  const top = PLANS[PLANS.length - 1]!;
  return [
    {
      title: "1. Quem oferece o Nutrindo",
      blocks: [
        {
          text: `O Nutrindo (${SELLER.site}) é oferecido por ${SELLER.name}, pessoa física, ${SELLER.document}, com endereço em ${SELLER.address}. Contato: ${SELLER.email}.`,
        },
        {
          text: "Estes termos valem para o nutricionista que cria uma conta no Nutrindo e contrata uma faixa paga. Ao assinar, você declara que leu e concorda com eles.",
        },
      ],
    },
    {
      title: "2. O que é o serviço",
      blocks: [
        {
          text: "O Nutrindo é uma plataforma on-line para o nutricionista cadastrar pacientes, montar e entregar planos alimentares e acompanhar os registros de refeições. Funciona no navegador do celular, do tablet ou do computador, sem instalação.",
        },
        {
          text: "É uma ferramenta de apoio. As orientações, os planos e as decisões sobre cada paciente são do nutricionista, que responde por eles perante o paciente e o conselho profissional.",
        },
      ],
    },
    {
      title: "3. Faixas e preços",
      blocks: [
        { text: "O preço depende de quantos pacientes ativos você acompanha:" },
        { list: PLANS.map(planLine) },
        {
          text: `Contam para o limite os pacientes ativos. Pacientes desativados não contam e podem ser reativados se couberem na faixa. Acima de ${fmtNumber(top.maxPatients)} pacientes, a contratação é combinada pelo e-mail ${CONTACT_TIER.email}.`,
        },
        { text: "Os preços são os que aparecem na tela de pagamento no momento da contratação." },
      ],
    },
    {
      title: "4. Pagamento",
      blocks: [
        {
          text: "A assinatura é paga com cartão de crédito, em cobrança automática todo mês, no mesmo dia do mês em que você assinou. O pagamento é processado pelo Mercado Pago, que recebe e guarda os dados do cartão. O Nutrindo não vê nem guarda o número do cartão.",
        },
        {
          text: "A faixa paga começa a valer assim que a primeira cobrança é aprovada. O comprovante de cada cobrança fica disponível no Mercado Pago e na fatura do seu cartão.",
        },
      ],
    },
    {
      title: "5. Mudança de faixa",
      blocks: [
        {
          list: [
            `Para uma faixa maior: você paga hoje só a diferença entre as duas faixas, proporcional aos dias que faltam até a próxima cobrança, no cartão ou no Pix (o código Pix vale ${PLAN_CHANGE_TTL_MINUTES} minutos). A faixa nova vale assim que o pagamento é aprovado e, da próxima cobrança em diante, a assinatura passa ao preço da faixa nova. Se a diferença ficar abaixo de ${fmtPrice(MIN_PRORATION_AMOUNT)}, nada é cobrado agora e a faixa nova começa na próxima cobrança.`,
            "Para uma faixa paga menor: a mudança fica agendada para a próxima cobrança, já com o preço menor. Até lá você continua na faixa atual e pode desfazer o agendamento.",
            "Em nenhum caso algo é apagado. Se você tiver mais pacientes ativos do que o limite da faixa nova, nenhum paciente é desativado, mas você não consegue cadastrar nem reativar pacientes até ficar dentro do limite.",
          ],
        },
      ],
    },
    {
      title: "6. Cancelamento",
      blocks: [
        {
          text: "Você cancela quando quiser, em Configurações, Meu plano, sem multa e sem prazo mínimo. A cobrança para na hora.",
        },
        {
          text: "Você continua na faixa paga até o fim do período já pago e depois passa para a faixa Inicial, gratuita. Fora do direito de arrependimento (item 7), o período em curso não é devolvido. Nada é apagado: para voltar a uma faixa paga, é só assinar de novo.",
        },
      ],
    },
    {
      title: "7. Direito de arrependimento",
      blocks: [
        {
          text: `Em até ${WITHDRAWAL_DAYS} dias da contratação de uma faixa paga, ou do pagamento de uma mudança para uma faixa maior, você pode desistir e receber de volta o valor integral pago, como garante o art. 49 do Código de Defesa do Consumidor.`,
        },
        {
          text: `Para isso, cancele a assinatura em Configurações, Meu plano, e peça a devolução pelo e-mail ${SELLER.email}. A devolução é feita no mesmo meio de pagamento: no cartão, o estorno pode levar até duas faturas para aparecer, conforme o banco emissor. Com a devolução, a conta volta para a faixa Inicial.`,
        },
      ],
    },
    {
      title: "8. Pagamento não aprovado",
      blocks: [
        {
          text: `Se a cobrança do mês não for aprovada, você é avisado em Configurações, Meu plano, e tem ${OVERDUE_GRACE_DAYS} dias para regularizar, informando outro cartão. Nesse prazo a faixa paga continua valendo e o Mercado Pago pode tentar a cobrança de novo.`,
        },
        {
          text: `Depois de ${OVERDUE_GRACE_DAYS} dias sem pagamento, a assinatura é cancelada e a conta passa para a faixa Inicial. Nada é apagado.`,
        },
      ],
    },
    {
      title: "9. Reajuste de preço",
      blocks: [
        {
          text: `O preço das faixas pode ser reajustado. O aviso chega por e-mail com pelo menos ${NOTICE_DAYS} dias de antecedência e o novo valor só vale a partir da cobrança seguinte a esse prazo. Se não concordar, você pode cancelar antes, sem custo.`,
        },
      ],
    },
    {
      title: "10. Dados dos pacientes",
      blocks: [
        {
          text: "Você é o responsável pelos dados dos seus pacientes e pelas decisões sobre eles (controlador, na LGPD). O Nutrindo guarda e organiza esses dados em seu nome, seguindo as suas instruções, e não os usa para nenhum outro fim, nem para publicidade. Cada paciente aceita o termo de consentimento para dados de saúde ao entrar pelo seu convite.",
        },
        {
          text: `Os dados ficam em servidores no Brasil. Detalhes na Política de privacidade. Ao cancelar a assinatura, nada é apagado. Para excluir a sua conta e os dados dela, peça pelo e-mail ${SELLER.email}, respeitados os prazos que a lei e o conselho profissional exigem para registros de saúde.`,
        },
      ],
    },
    {
      title: "11. Uso da conta",
      blocks: [
        {
          list: [
            "A conta de nutricionista é pessoal e exige registro ativo no Conselho Regional de Nutricionistas (CRN).",
            "Mantenha seus dados de cadastro verdadeiros e atualizados e não compartilhe seu acesso.",
            "Use o Nutrindo de acordo com a lei e com o Código de Ética do Nutricionista.",
            "Contas usadas para fraude ou em desacordo com estes termos podem ser suspensas, com aviso pelo e-mail cadastrado.",
          ],
        },
      ],
    },
    {
      title: "12. Disponibilidade",
      blocks: [
        {
          text: "O Nutrindo é mantido para funcionar o tempo todo, mas pode ficar fora do ar por manutenção ou por falhas de fornecedores (hospedagem, e-mail, pagamento). Manutenções programadas são feitas, sempre que possível, fora do horário comercial.",
        },
      ],
    },
    {
      title: "13. Mudanças nestes termos",
      blocks: [
        {
          text: `Mudanças nestes termos são avisadas por e-mail ou no próprio Nutrindo com pelo menos ${NOTICE_DAYS} dias de antecedência. Se não concordar com a nova versão, você pode cancelar antes de ela valer, sem custo.`,
        },
      ],
    },
    {
      title: "14. Contato e foro",
      blocks: [
        {
          text: `Dúvidas, pedidos e reclamações: ${SELLER.email}. Fica eleito o foro do domicílio do assinante para resolver qualquer questão sobre estes termos.`,
        },
      ],
    },
  ];
}
