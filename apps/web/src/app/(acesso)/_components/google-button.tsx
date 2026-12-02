"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useInAppBrowser } from "@/lib/auth/use-in-app-browser";
import { createClient } from "@/lib/supabase/client";

const GOOGLE_ENABLED = process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === "true";

/** "Continuar com Google". Some se o provedor não está ligado ou no navegador embutido (o Google bloqueia). */
export function GoogleButton({ onBeforeRedirect }: { onBeforeRedirect?: () => void }) {
  const inApp = useInAppBrowser();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!GOOGLE_ENABLED || inApp) return null;

  const onClick = async () => {
    setPending(true);
    setFailed(false);
    onBeforeRedirect?.();
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setPending(false);
      setFailed(true);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Button onClick={onClick} disabled={pending}>
        {pending ? "Abrindo o Google…" : "Continuar com Google"}
      </Button>
      {failed && <p className="type-body-sm text-danger">Não foi possível abrir o Google. Tente de novo.</p>}
    </div>
  );
}
