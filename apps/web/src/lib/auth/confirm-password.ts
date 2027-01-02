import { createClient } from "@/lib/supabase/client";

/** Ajuda (?) do campo "Senha do Nutrindo", nos diálogos que pedem a senha de novo. */
export const PASSWORD_HELP =
  "É a mesma senha que você usa para entrar no Nutrindo, não a do seu banco. Pedimos de novo para confirmar que é você.";

/** Confere a senha entrando de novo (a API exige entrada recente nas ações sensíveis). */
export async function confirmPassword(email: string, password: string): Promise<boolean> {
  const { error } = await createClient().auth.signInWithPassword({ email, password });
  return !error;
}
