import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";

export type Crumb = { label: string; href?: string };

type Props = {
  title: ReactNode;
  /** Linha pequena acima do título (ex.: data por extenso). */
  eyebrow?: ReactNode;
  subtitle?: ReactNode;
  breadcrumb?: Crumb[];
  badges?: ReactNode;
  /** No celular, as ações ocupam a largura toda. */
  actions?: ReactNode;
};

export function PageHeader({ title, eyebrow, subtitle, breadcrumb, badges, actions }: Props) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
      <div className="flex min-w-0 flex-col gap-2">
        {breadcrumb && breadcrumb.length > 0 && (
          <nav aria-label="Trilha" className="flex flex-wrap items-center gap-2 type-body-sm text-text-tertiary">
            {breadcrumb.map((c, i) => (
              <Fragment key={`${c.label}-${i}`}>
                {i > 0 && <ChevronRight aria-hidden="true" className="size-4" />}
                {c.href ? (
                  <Link href={c.href} className="font-medium text-primary hover:underline">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="min-w-0 truncate" title={c.label}>
                    {c.label}
                  </span>
                )}
              </Fragment>
            ))}
          </nav>
        )}
        {eyebrow && <p className="type-body-sm text-text-tertiary">{eyebrow}</p>}
        <h1 className="type-h2">{title}</h1>
        {subtitle && <p className="type-body-sm text-text-secondary">{subtitle}</p>}
        {badges && <div className="flex flex-wrap items-center gap-2">{badges}</div>}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">{actions}</div>
      )}
    </div>
  );
}
