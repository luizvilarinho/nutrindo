import type { ButtonHTMLAttributes } from "react";
import { cn, hasDisplay } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "icon";
export type ButtonSize = "md" | "sm";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "border-transparent bg-primary text-neutral-0 hover:bg-primary-hover",
  secondary: "border-border-strong bg-surface text-text hover:bg-surface-muted",
  ghost: "border-transparent bg-transparent text-primary hover:bg-primary-subtle",
  danger: "border-danger bg-surface text-danger hover:bg-danger-bg",
  icon: "border-transparent bg-transparent text-text-secondary hover:bg-surface-muted hover:text-text",
};

const SIZES: Record<ButtonSize, string> = {
  md: "h-12 px-4 sm:h-10",
  sm: "h-10 px-2 sm:h-8",
};

const ICON_SIZES: Record<ButtonSize, string> = {
  md: "size-12 sm:size-10",
  sm: "size-10 sm:size-8",
};

/** Classes de botão, para usar também em `<Link>`. */
export function buttonClasses(variant: ButtonVariant = "secondary", size: ButtonSize = "md", className?: string): string {
  return cn(
    // `className` pode trocar o `display` (ex.: `hidden sm:inline-flex`) sem conflito com o padrão.
    !hasDisplay(className) && "inline-flex",
    "shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-sm border type-button transition-colors duration-150 ease-out",
    "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
    VARIANTS[variant],
    variant === "icon" ? ICON_SIZES[size] : SIZES[size],
    className,
  );
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

/** Botão. A variante `icon` exige `aria-label`. */
export function Button({ variant = "secondary", size = "md", className, type = "button", ...rest }: Props) {
  return <button type={type} className={buttonClasses(variant, size, className)} {...rest} />;
}
