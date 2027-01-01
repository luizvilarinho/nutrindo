import { createClient } from "@/lib/supabase/client";

/** Confere a senha entrando de novo (a API exige entrada recente nas ações sensíveis). */
export async function confirmPassword(email: string, password: string): Promise<boolean> {
  const { error } = await createClient().auth.signInWithPassword({ email, password });
  return !error;
}
