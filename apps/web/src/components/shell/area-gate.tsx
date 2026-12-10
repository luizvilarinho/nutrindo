import type { Viewer } from "@nutrindo/core";
import { canEnterPatientArea } from "@nutrindo/core";
import { TRPCError } from "@trpc/server";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getServerCaller } from "@/trpc/server";
import { AreaBlocked } from "./area-blocked";

/** Viewer da sessão. Sem sessão vai para a entrada; sem perfil, para as boas-vindas. Use dentro de `<Suspense>`. */
async function requireViewer(): Promise<Viewer> {
  let viewer: Viewer | null = null;
  try {
    viewer = await (await getServerCaller()).viewer.me();
  } catch (e) {
    if (!(e instanceof TRPCError && e.code === "UNAUTHORIZED")) throw e;
  }
  if (!viewer) redirect("/entrar");
  if (!viewer.profile) redirect("/boas-vindas");
  return viewer;
}

/** Guarda da área do nutricionista (a API confere de novo em cada chamada). */
export async function NutritionistGate({ children }: { children: ReactNode }) {
  const viewer = await requireViewer();
  if (viewer.areas.includes("nutritionist")) return children;
  return (
    <AreaBlocked
      title="Esta área é para nutricionistas"
      text="Sua conta não tem o painel do nutricionista."
      home={viewer.areas.includes("patient") ? { href: "/p/hoje", label: "Ir para a área do paciente" } : null}
    />
  );
}

/**
 * Guarda da área do paciente. Paciente sem vínculo passa (estado vazio da área).
 * Com vínculo, usa o aceito mais recente: precisa estar ativo e com os aceites.
 */
export async function PatientGate({ children }: { children: ReactNode }) {
  const viewer = await requireViewer();
  if (!viewer.areas.includes("patient")) {
    return (
      <AreaBlocked
        title="Esta área é para pacientes"
        text="Sua conta ainda não tem a área do paciente."
        home={viewer.areas.includes("nutritionist") ? { href: "/inicio", label: "Ir para a área do nutricionista" } : null}
      />
    );
  }

  const links = viewer.patientLinks;
  if (links.length === 0 || links.some(canEnterPatientArea)) return children;

  // Nutricionista com o vínculo bloqueado continua com a volta ao painel.
  const panel = viewer.areas.includes("nutritionist") ? { href: "/inicio", label: "Ir para a área do nutricionista" } : null;
  const link = links[0]!;
  if (!link.active) {
    return <AreaBlocked title="Seu acesso está pausado" text="Fale com quem acompanha você para voltar a ver o plano." home={panel} />;
  }
  return (
    <AreaBlocked
      title="Falta sua autorização"
      text={
        link.inviteToken
          ? "Antes de ver o plano, leia e aceite os termos do convite."
          : "Antes de ver o plano, você precisa aceitar o convite. Peça um novo convite a quem acompanha você."
      }
      inviteToken={link.inviteToken}
      home={panel}
    />
  );
}
