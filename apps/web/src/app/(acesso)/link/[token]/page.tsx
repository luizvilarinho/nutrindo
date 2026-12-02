import { redirect } from "next/navigation";

/** Links antigos do mock: o link de acesso agora passa por `/auth/confirm`. */
export default function Page() {
  redirect("/entrar");
}
