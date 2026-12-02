import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-sm bg-neutral-100 motion-reduce:animate-none", className)} />;
}

/** Esqueleto genérico de página (fallback de `<Suspense>`). */
export function PageSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-[1344px] flex-col gap-6 px-4 py-4 sm:px-6 sm:py-6 lg:gap-8 lg:px-8 lg:py-8" aria-busy="true">
      <span className="sr-only">Carregando</span>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-64" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-32 rounded-md" />
        <Skeleton className="h-32 rounded-md" />
        <Skeleton className="h-32 rounded-md" />
      </div>
      <Skeleton className="h-64 rounded-md" />
    </div>
  );
}
