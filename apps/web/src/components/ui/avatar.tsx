import { cn, hasDisplay } from "@/lib/cn";
import { initials } from "@/lib/format";

export type AvatarTone = "peach" | "green" | "sage" | "neutral";

const SIZES = {
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-16 text-xl",
} as const;

const TONES: Record<AvatarTone, string> = {
  peach: "bg-peach-100",
  green: "bg-green-100",
  sage: "bg-sage",
  neutral: "bg-neutral-100",
};

const ORDER: AvatarTone[] = ["peach", "green", "sage", "neutral"];

/** Tom estável a partir de um texto (ex.: id do paciente). */
export function avatarTone(seed: string): AvatarTone {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return ORDER[h % ORDER.length];
}

type Props = {
  name: string;
  size?: keyof typeof SIZES;
  tone?: AvatarTone;
  className?: string;
};

/** Iniciais num círculo. Decorativo: o nome deve aparecer ao lado. */
export function Avatar({ name, size = "md", tone = "peach", className }: Props) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        // `className` pode trocar o `display` (ex.: `hidden sm:grid`) sem conflito com o padrão.
        !hasDisplay(className) && "grid",
        "shrink-0 place-items-center rounded-full font-semibold text-neutral-800",
        SIZES[size],
        TONES[tone],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
