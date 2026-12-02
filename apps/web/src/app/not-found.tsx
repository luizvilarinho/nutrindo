import { NotFoundState } from "@/components/domain/not-found-state";
import { Logo } from "@/components/domain/logo";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 px-4 py-12">
      <Logo />
      <NotFoundState
        title="Página não encontrada"
        description="O endereço pode ter mudado ou não existe mais."
        backHref="/"
        backLabel="Voltar ao início"
      />
    </main>
  );
}
