import type { ConsentKind, Nutritionist } from "@nutrindo/core";
import { TERMS_VERSION_LABEL, termSections, type TermSection } from "@/lib/terms";

const P = "type-body text-text [overflow-wrap:anywhere]";

/** Texto de um termo em seções, com a versão no fim. `headingLevel` 2 quando o termo vem logo abaixo do `h1` da página. */
export function TermBody({ sections, version, headingLevel = 3 }: { sections: TermSection[]; version: string; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className="flex flex-col gap-6">
      {sections.map((section, i) => (
        <section key={section.title ?? i} className="flex flex-col gap-2">
          {section.title && <Heading className="type-body font-semibold text-text">{section.title}</Heading>}
          {section.blocks.map((block, j) =>
            "text" in block ? (
              <p key={j} className={P}>
                {block.text}
              </p>
            ) : block.ordered ? (
              <ol key={j} className="flex list-decimal flex-col gap-2 pl-6 type-body text-text marker:text-text-tertiary marker:tabular-nums">
                {block.list.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ol>
            ) : (
              <ul key={j} className="flex list-disc flex-col gap-2 pl-6 type-body text-text">
                {block.list.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ),
          )}
        </section>
      ))}
      <p className="type-body-sm text-text-tertiary">{version}</p>
    </div>
  );
}

/** Texto completo de um termo (LGPD ou TCLE), da fonte única `lib/terms`. Sem `nutritionist`: versão pública. */
export function TermText({
  kind,
  nutritionist,
  headingLevel,
}: {
  kind: ConsentKind;
  nutritionist: Nutritionist | null;
  headingLevel?: 2 | 3;
}) {
  return <TermBody sections={termSections(kind, nutritionist)} version={TERMS_VERSION_LABEL} headingLevel={headingLevel} />;
}
