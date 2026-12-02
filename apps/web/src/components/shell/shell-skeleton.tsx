import { Skeleton } from "../ui/skeleton";

/** Esqueleto da casca do nutricionista enquanto os dados carregam no cliente. */
export function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh" aria-busy="true">
      <span className="sr-only">Carregando</span>
      <div className="hidden w-16 shrink-0 border-r border-border bg-surface sm:block lg:w-64" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="h-16 border-b border-border bg-surface" />
        <div className="mx-auto flex w-full max-w-[1344px] flex-col gap-6 px-4 py-4 sm:px-6 sm:py-6 lg:gap-8 lg:px-8 lg:py-8">
          <Skeleton className="h-10 w-64" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-32 rounded-md" />
            <Skeleton className="h-32 rounded-md" />
            <Skeleton className="h-32 rounded-md" />
            <Skeleton className="h-32 rounded-md" />
          </div>
          <Skeleton className="h-80 rounded-md" />
        </div>
      </div>
    </div>
  );
}

/** Esqueleto da área do paciente. */
export function PatientShellSkeleton() {
  return (
    <div className="flex min-h-dvh flex-col" aria-busy="true">
      <span className="sr-only">Carregando</span>
      <div className="h-16 border-b border-border bg-surface" />
      <div className="mx-auto flex w-full max-w-[640px] flex-col gap-6 px-4 pt-6 sm:px-0 sm:pt-12">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-40 rounded-md" />
        <Skeleton className="h-64 rounded-md" />
      </div>
    </div>
  );
}
