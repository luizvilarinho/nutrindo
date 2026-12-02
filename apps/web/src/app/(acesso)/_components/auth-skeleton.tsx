import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto do cartão de acesso enquanto os dados do navegador carregam. */
export function AuthSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <span className="sr-only">Carregando</span>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="mt-4 h-12 w-full sm:h-10" />
    </div>
  );
}
