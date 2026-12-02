import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto do conteúdo de uma aba (o cabeçalho do paciente já está na tela). */
export function TabSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <span className="sr-only">Carregando</span>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-40 rounded-md" />
        <Skeleton className="h-40 rounded-md" />
        <Skeleton className="h-40 rounded-md" />
      </div>
      <Skeleton className="h-64 rounded-md" />
    </div>
  );
}
