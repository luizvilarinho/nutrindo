import { redirect } from "next/navigation";

/** A entrada é `/entrar`; quem já entrou é levado pelo proxy para a sua área. */
export default function Home() {
  redirect("/entrar");
}
