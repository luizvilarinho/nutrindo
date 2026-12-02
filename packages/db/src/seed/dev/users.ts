// Contas do seed de desenvolvimento (pnpm db:seed:dev). Só para o Supabase local.
// Repetidas no README ("Contas de teste"). Não copie a senha para reports, issues ou chat.
import type { AppArea } from "@nutrindo/core";

/** Senha comum de todas as contas do seed local. */
export const DEV_PASSWORD = "nutrindo-local-2026";

/** Domínio reservado (.test): o seed apaga e recria todas as contas deste domínio. */
export const DEV_EMAIL_DOMAIN = "@nutrindo.test";

export type DevUserKey = "nutri" | "nutri2" | "marina" | "rafael" | "tiago" | "semVinculo";

export type DevUser = {
  email: string;
  fullName: string;
  phone: string;
  /** Área escolhida no cadastro. */
  area: AppArea;
  /** O que a conta tem no cenário (README). */
  description: string;
};

export const DEV_USERS: Record<DevUserKey, DevUser> = {
  nutri: {
    email: "nutri@nutrindo.test",
    fullName: "Ana Ribeiro",
    phone: "11987654321",
    area: "nutritionist",
    description: "Nutricionista principal: 48 pacientes, planos, modelos, alimentos próprios e check-ins.",
  },
  nutri2: {
    email: "nutri2@nutrindo.test",
    fullName: "Bruno Siqueira",
    phone: "21987651234",
    area: "nutritionist",
    description: "Segunda nutricionista: 2 pacientes e 1 modelo (para testar isolamento).",
  },
  marina: {
    email: "marina@nutrindo.test",
    fullName: "Marina Costa",
    phone: "11998761234",
    area: "patient",
    description: "Paciente da principal, atendimento remoto (LGPD e TCLE), plano vigente, rascunho e check-ins.",
  },
  rafael: {
    email: "rafael@nutrindo.test",
    fullName: "Rafael Mendes",
    phone: "11991112222",
    area: "patient",
    description: "Paciente da principal com plano publicado ainda não lido.",
  },
  tiago: {
    email: "tiago@nutrindo.test",
    fullName: "Tiago Nunes",
    phone: "11993334444",
    area: "patient",
    description: "Paciente da principal com vínculo aceito e sem plano.",
  },
  semVinculo: {
    email: "paciente@nutrindo.test",
    fullName: "Lívia Torres",
    phone: "11995556666",
    area: "patient",
    description: "Conta de paciente sem nutricionista.",
  },
};

/** Paciente com convite pendente do cenário (criar conta com este e-mail para aceitar). */
export const DEMO_INVITE = { token: "demo-beatriz", email: "beatriz@nutrindo.test" } as const;
