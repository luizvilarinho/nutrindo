import Link from "next/link";
import { buttonClasses } from "../ui/button";
import { EmptyState } from "../ui/empty-state";

type Props = {
  title: string;
  description?: string;
  backHref: string;
  backLabel: string;
};

export function NotFoundState({ title, description, backHref, backLabel }: Props) {
  return (
    <EmptyState
      title={title}
      description={description}
      actions={
        <Link href={backHref} className={buttonClasses("secondary")}>
          {backLabel}
        </Link>
      }
    />
  );
}
