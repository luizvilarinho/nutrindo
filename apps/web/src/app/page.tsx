import { ApiStatus } from "./api-status";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">Nutrindo</h1>
      <p className="max-w-md opacity-70">
        Nutricionistas montam e enviam dietas. Pacientes acompanham calorias e macros de forma
        simples.
      </p>
      <ApiStatus />
    </main>
  );
}
