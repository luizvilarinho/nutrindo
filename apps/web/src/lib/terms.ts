import { TERMS_VERSION, type ConsentKind, type Nutritionist } from "@nutrindo/core";
import { fmtPhone } from "./format";

// Fonte única dos termos aceitos pelo paciente (convite e perfil). Rascunho de produto:
// precisa de revisão jurídica antes do piloto.

export const TERMS_VERSION_LABEL = `Versão ${TERMS_VERSION} · dezembro de 2026`;

export const TERM_TITLES: Record<ConsentKind, string> = {
  lgpd: "Termo de consentimento para dados de saúde (LGPD)",
  tcle: "Termo de Consentimento Livre e Esclarecido para telenutrição (TCLE)",
};

export function crnLabel(n: Nutritionist): string {
  return `CRN-${n.crnRegion} ${n.crnNumber}`;
}

/** Resumo do consentimento LGPD mostrado no passo do convite (rótulo + texto). */
export function lgpdSummary(nutritionistName: string): { term: string; text: string }[] {
  return [
    {
      term: "Quais dados",
      text: "Nome, e-mail, data de nascimento, peso e altura, objetivos, rotina, restrições e alergias, seu plano alimentar e os registros das suas refeições.",
    },
    { term: "Para quê", text: "Só para o seu acompanhamento nutricional." },
    { term: "Quem vê", text: `Você e ${nutritionistName}. Nenhuma outra pessoa no Nutrindo.` },
    { term: "Onde ficam", text: "Em servidores no Brasil, com acesso protegido." },
    { term: "Por quanto tempo", text: "Enquanto durar o acompanhamento e pelo prazo que a lei exige para registros de saúde." },
    {
      term: "Seus direitos",
      text: "Ver, corrigir, receber uma cópia ou pedir a exclusão dos seus dados, e retirar esta autorização quando quiser, em Perfil ou falando com quem acompanha você.",
    },
  ];
}

/** Os 9 itens do TCLE de telenutrição (modelo do Anexo I da Res. CFN 760/2023, em linguagem simples). */
export const TCLE_ITEMS = [
  "Vou passar informações verdadeiras a quem me atende, que servem de base para o atendimento.",
  "Vou estar em um ambiente adequado, com privacidade e segurança, sem interferência de outras pessoas.",
  "A forma do atendimento, a continuidade e o pagamento seguem o que eu combinar antes com quem me atende.",
  "O atendimento que envolve meus dados pessoais e de saúde não pode ser gravado nem compartilhado em áudio, imagem, vídeo ou captura de tela, por mim ou por quem me atende.",
  "Gravações em situações que não envolvam esses dados precisam ser combinadas e formalizadas antes entre nós.",
  "Eu e quem me atende somos responsáveis por manter funcionando os meios de comunicação usados no atendimento (telefone, internet, aplicativos).",
  "Quem me atende repassa ao meu plano de saúde os dados essenciais para a cobrança do serviço, quando o plano pedir.",
  "O atendimento a distância tem limites, porque não permite procedimentos que exigem contato presencial.",
  "Posso escolher a forma de atendimento que preferir entre as que me forem oferecidas.",
];

export type TermBlock = { text: string } | { list: string[]; ordered?: boolean };
export type TermSection = { title?: string; blocks: TermBlock[] };

/**
 * Texto completo do termo, em seções, com os dados de quem atende.
 * Sem `nutritionist` (páginas públicas de Termos e Privacidade): o mesmo texto, com "quem acompanha você" no lugar do nome.
 */
export function termSections(kind: ConsentKind, nutritionist: Nutritionist | null): TermSection[] {
  const contact = nutritionist ? `${nutritionist.email} · ${fmtPhone(nutritionist.phone)}` : null;
  const who = nutritionist ? `${nutritionist.name} (${crnLabel(nutritionist)})` : "O nutricionista que acompanha você";
  if (kind === "tcle") {
    return [
      {
        blocks: [
          { text: `Atendimento a distância com ${nutritionist ? who : "o nutricionista que acompanha você"}, pelo Nutrindo e pelos meios combinados.` },
          { text: "Declaro que recebi estas informações e estou de acordo:" },
          { list: TCLE_ITEMS, ordered: true },
        ],
      },
    ];
  }
  return [
    {
      title: "1. Quem cuida dos seus dados",
      blocks: [
        {
          text: `${who} é responsável pelo seu atendimento e pelas decisões sobre os seus dados.${contact ? ` Contato: ${contact}.` : ""}`,
        },
        { text: "O Nutrindo é a plataforma que guarda e organiza esses dados em nome de quem atende você, seguindo as instruções recebidas e este termo." },
      ],
    },
    {
      title: "2. Quais dados tratamos",
      blocks: [
        {
          list: [
            "Dados de identificação e contato: nome, e-mail, telefone e data de nascimento.",
            "Dados de saúde: peso, altura, objetivos, rotina, atividade física, preferências, aversões, restrições e alergias.",
            "Seu plano alimentar e os registros que você faz das refeições, com comentários.",
            "Registros de acesso, como data e hora em que você entrou e aceitou os termos.",
          ],
        },
      ],
    },
    {
      title: "3. Para que usamos",
      blocks: [
        {
          text: "Só para o seu acompanhamento nutricional: montar e entregar seu plano, acompanhar como foram as refeições e avaliar sua evolução. Seus dados não são vendidos nem usados para publicidade.",
        },
      ],
    },
    {
      title: "4. Com quem compartilhamos",
      blocks: [
        {
          text: "Com ninguém além de quem acompanha você. Fornecedores de infraestrutura (hospedagem e envio de e-mail) processam os dados só para o Nutrindo funcionar, com obrigação de sigilo. Também podemos fornecer dados quando a lei ou uma autoridade exigir.",
        },
        {
          text: "Para medir o uso do site, o Vercel Web Analytics recebe as páginas visitadas e mostra só números agregados, sem cookies e sem nenhum dado de saúde. O endereço IP e o navegador chegam a esse fornecedor, que não os guarda.",
        },
      ],
    },
    {
      title: "5. Onde ficam e como protegemos",
      blocks: [
        {
          text: "Os dados ficam em servidores no Brasil. O acesso exige login, a conexão é criptografada e os acessos ficam registrados. Só você e quem acompanha você veem seus dados.",
        },
      ],
    },
    {
      title: "6. Por quanto tempo",
      blocks: [
        {
          text: "Enquanto durar o acompanhamento. Depois disso, os registros de saúde ficam guardados pelo prazo que a lei e o conselho profissional exigem para prontuários e, ao fim desse prazo, são apagados ou tornados anônimos.",
        },
      ],
    },
    {
      title: "7. Seus direitos",
      blocks: [
        { text: "Você pode, a qualquer momento e sem custo:" },
        {
          list: [
            "confirmar se tratamos seus dados e ver quais são;",
            "corrigir dados incompletos, errados ou desatualizados;",
            "receber uma cópia dos seus dados;",
            "pedir a exclusão ou a anonimização de dados desnecessários;",
            "saber com quem seus dados foram compartilhados;",
            "não autorizar, sabendo o que acontece nesse caso (item 8).",
          ],
        },
      ],
    },
    {
      title: "8. Como retirar a autorização",
      blocks: [
        {
          text: "Você pode retirar esta autorização em Perfil ou falando com quem acompanha você. Sem a autorização, seu acesso ao Nutrindo é encerrado e quem acompanha você pode combinar outra forma de entregar o plano. Os registros de saúde já feitos podem continuar guardados pelo prazo que a lei exige para prontuários.",
        },
      ],
    },
    {
      title: "9. Contato",
      blocks: [
        {
          text: `Para dúvidas ou para exercer seus direitos, fale com ${nutritionist ? `${nutritionist.name} (${contact})` : "quem acompanha você"} ou com o Nutrindo, pelo canal de privacidade informado no site.`,
        },
      ],
    },
  ];
}
