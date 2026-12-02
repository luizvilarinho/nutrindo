import Link from "next/link";
import { Logo } from "../domain/logo";
import { GlobalSearch, MobileSearchButton } from "./global-search";

/** Barra superior do painel: logo (celular) e busca global. Sem notificações no MVP. */
export function Topbar() {
  return (
    <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b border-border bg-surface pr-2 pl-4 sm:px-6 lg:px-8 print:hidden">
      <Link href="/inicio" aria-label="Nutrindo, início" className="sm:hidden">
        <Logo />
      </Link>
      <GlobalSearch />
      <span className="flex-1" />
      <MobileSearchButton />
    </header>
  );
}
