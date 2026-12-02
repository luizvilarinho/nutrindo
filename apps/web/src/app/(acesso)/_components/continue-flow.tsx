"use client";

import { resolveNextPath, type AppArea, type Viewer } from "@nutrindo/core";
import { Stethoscope, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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
 * Com perfil: `next` da área da pessoa, senão o destino padrão; com as duas áreas, pergunta.
 */
export function ContinueFlow() {
  const router = useRouter();
  const nextParam = useSearchParams().get("next");
  const viewer = useViewer();
  const { mutateAsync: completeOnboarding } = useCompleteOnboarding();
  const [choosing, setChoosing] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    const data = viewer.data;
    if (!data || started.current) return;
    started.current = true;

    const goTo = (v: Viewer) => {
      const next = resolveNextPath(nextParam ?? takeRememberedNext(), v.areas);
      if (next) router.replace(next);
      else if (v.areas.length > 1) setChoosing(true);
      else router.replace(AREA_HOME[v.areas[0] ?? "patient"]);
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

  if (!choosing) return <AuthSkeleton />;

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">Para onde você quer ir?</h1>
        <p className="type-body text-text-secondary">Sua conta tem as duas áreas. Escolha por onde começar.</p>
      </div>
      <div className="flex flex-col gap-4">
        <AreaChoice href={AREA_HOME.nutritionist} icon={<Stethoscope aria-hidden="true" className="size-6" strokeWidth={1.5} />} title="Área do nutricionista" text="Pacientes, planos e acompanhamento." />
        <AreaChoice href={AREA_HOME.patient} icon={<UserRound aria-hidden="true" className="size-6" strokeWidth={1.5} />} title="Área do paciente" text="Seu plano e o registro das refeições." />
      </div>
    </>
  );
}

function AreaChoice({ href, icon, title, text }: { href: string; icon: React.ReactNode; title: string; text: string }) {
  return (
    <Link
      href={href}
      className="flex items-start gap-4 rounded-md border border-border bg-surface p-4 transition-colors duration-150 ease-out hover:border-primary hover:bg-primary-subtle"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-peach-50 text-peach-700">{icon}</span>
      <span className="flex min-w-0 flex-col">
        <span className="type-body font-medium text-text">{title}</span>
        <span className="type-body-sm text-text-secondary">{text}</span>
      </span>
    </Link>
  );
}
