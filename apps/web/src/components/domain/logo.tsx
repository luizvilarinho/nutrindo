import { cn } from "@/lib/cn";

const APPLE_BODY =
  "M12 8.2c-1.4-1.2-3.5-1.5-5.2-.4C4.7 9.2 4.4 12.1 5.4 14.8c1.1 3 3.7 5.2 6.6 5.2s5.5-2.2 6.6-5.2c1-2.7.7-5.6-1.4-7-1.7-1.1-3.8-.8-5.2.4z";
const APPLE_LEAF = "M12.4 7.4c.4-2 1.9-3.4 4-3.6-.3 2-1.9 3.4-4 3.6z";

/** Símbolo do logo: maçã pêssego sólida com uma maçã branca menor dentro, sobre musgo (32px). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-sm bg-green-500", className)}>
      <svg viewBox="0 0 24 24" className="size-6">
        <path d="M12 8.2c0-1.4-.3-2.6-1-3.6" fill="none" strokeWidth="1.5" strokeLinecap="round" className="stroke-peach-300" />
        <path d={APPLE_LEAF} className="fill-peach-300" />
        <path d={APPLE_BODY} className="fill-peach-300" />
        <g transform="translate(12 14.4) scale(.42) translate(-12 -12)" className="fill-white">
          <path d={APPLE_LEAF} />
          <path d={APPLE_BODY} />
        </g>
      </svg>
    </span>
  );
}

/** Símbolo + nome "Nutrindo". `nameClassName` permite esconder o nome em telas estreitas. */
export function Logo({ className, nameClassName }: { className?: string; nameClassName?: string }) {
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <LogoMark />
      <span className={cn("font-serif text-2xl font-medium tracking-tight text-text", nameClassName)}>Nutrindo</span>
    </span>
  );
}
