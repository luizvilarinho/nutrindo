"use client";

import { resolveNextPath, type AppArea, type Viewer } from "@nutrindo/core";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { z } from "zod";
import { ErrorState } from "@/components/ui/error-state";
import { useCompleteOnboarding, useViewer } from "@/lib/api/viewer";
import { isUnauthorized } from "@/lib/api/errors";
import { rememberNext, takeRememberedNext } from "@/lib/auth/next-path";
import { createClient } from "@/lib/supabase/client";
import { AuthSkeleton } from "./auth-skeleton";

const AREA_HOME: Record<AppArea, string> = { nutritionist: "/inicio", patient: "/p/hoje" };

/** Dados do cadastro guardados no `user_metadata` pelo `signUp`. */
const signupMetadataSchema = z.object({
  full_name: z.string(),
  signup: z.object({
    area: z.enum(["nutritionist", "patient"]),
    termsVersion: z.string(),
    phone: z.string().optional(),
    crnRegion: z.number().optional(),
    crnNumber: z.string().optional(),
  }),
});

/**
 * Para onde vai quem acabou de entrar (senha, código, link, Google ou confirmação do cadastro).
 * Sem perfil: completa o cadastro com os dados do `signUp` ou manda para `/boas-vindas`.
 * Com perfil: `next` da área da pessoa, senão o destino padrão. Nutricionista (que também tem a
 * área do paciente) vai para o painel; a troca de área fica no atalho dentro do app.
 */
export function ContinueFlow() {
  const router = useRouter();
  const nextParam = useSearchParams().get("next");
  const viewer = useViewer();
  const { mutateAsync: completeOnboarding } = useCompleteOnboarding();
  const started = useRef(false);

  useEffect(() => {
    const data = viewer.data;
    if (!data || started.current) return;
    started.current = true;

    const goTo = (v: Viewer) => {
      const next = resolveNextPath(nextParam ?? takeRememberedNext(), v.areas);
      router.replace(next ?? AREA_HOME[v.areas.includes("nutritionist") ? "nutritionist" : "patient"]);
    };

    if (data.profile) {
      goTo(data);
      return;
    }

    const toWelcome = () => {
      if (nextParam) rememberNext(nextParam);
      router.replace("/boas-vindas");
    };
    void (async () => {
      const { data: auth } = await createClient().auth.getUser();
      const meta = signupMetadataSchema.safeParse(auth.user?.user_metadata);
      if (!meta.success) return toWelcome();
      const { full_name, signup } = meta.data;
      try {
        goTo(await completeOnboarding({ ...signup, fullName: full_name }));
      } catch {
        toWelcome();
      }
    })();
  }, [viewer.data, nextParam, router, completeOnboarding]);

  if (viewer.isError && !isUnauthorized(viewer.error)) {
    return <ErrorState compact onRetry={() => viewer.refetch()} />;
  }

  return <AuthSkeleton />;
}
