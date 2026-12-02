/** "Pular para o conteúdo": primeiro item focável da casca; aparece só com o foco do teclado. */
export function SkipLink() {
  return (
    <a
      href="#conteudo"
      className="sr-only rounded-sm border border-border-strong bg-surface px-4 py-2 type-button text-primary shadow-md focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50"
    >
      Pular para o conteúdo
    </a>
  );
}
