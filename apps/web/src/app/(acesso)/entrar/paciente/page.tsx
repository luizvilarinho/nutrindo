import { redirect } from "next/navigation";

/** A entrada agora é única. */
export default function Page() {
  redirect("/entrar");
}
