// Fundo do site: grade fina com uma cruzinha em cada cruzamento, umas em negrito e outras não,
// para ter padrão sem parecer carimbado. É um <pattern> de SVG (não pesa nada), nas cores do tema,
// e fica parado enquanto a página rola por cima.

const CELL = 40;
// Azulejo de 7×5 quadrados: medidas ímpares e diferentes deixam a repetição difícil de notar.
const COLS = 7;
const ROWS = 5;
const ARM = 5; // meia largura da cruz

/** Sorteio fixo (sempre o mesmo) de quais cruzes ficam em negrito: ~1 em cada 4. */
const BOLD = (() => {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: COLS * ROWS }, () => rand() < 0.27);
})();

// Tudo deslocado meia célula para nenhuma cruz ficar cortada na borda do azulejo.
const at = (i: number) => i * CELL + CELL / 2;
const cross = (x: number, y: number) => `M${x - ARM} ${y}h${ARM * 2}M${x} ${y - ARM}v${ARM * 2}`;

const LINES = [
  ...Array.from({ length: COLS }, (_, i) => `M${at(i)} 0V${ROWS * CELL}`),
  ...Array.from({ length: ROWS }, (_, j) => `M0 ${at(j)}H${COLS * CELL}`),
].join("");

const crossesWhere = (bold: boolean) =>
  BOLD.flatMap((b, k) => (b === bold ? [cross(at(k % COLS), at(Math.floor(k / COLS)))] : [])).join("");
const LIGHT = crossesWhere(false);
const STRONG = crossesWhere(true);

export function GridBackdrop() {
  return (
    <svg className="pointer-events-none fixed inset-0 -z-10 size-full dark:opacity-45" aria-hidden>
      <defs>
        <pattern id="bg-grid" width={COLS * CELL} height={ROWS * CELL} patternUnits="userSpaceOnUse">
          <path d={LINES} fill="none" strokeWidth="1" className="stroke-line" opacity=".3" />
          <path d={LIGHT} fill="none" strokeWidth="1" className="stroke-muted" opacity=".18" />
          <path d={STRONG} fill="none" strokeWidth="1.8" strokeLinecap="square" className="stroke-muted" opacity=".38" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#bg-grid)" />
    </svg>
  );
}
