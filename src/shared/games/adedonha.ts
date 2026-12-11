// Adedonha: tipos, regras e categorias compartilhados entre o celular e o servidor.

export const ADEDONHA_PRESETS = [
  "Nome",
  "Animal",
  "Parte do corpo humano",
  "Lugar (país, cidade, estado)",
  "Fruta",
  "Comida",
  "Objeto",
  "Cor",
  "Profissão",
  "Marca",
  "Filme ou série",
  "Cantor ou banda",
  "Time de futebol",
  "Personagem",
  "Esporte",
  "Coisa que tem na cozinha",
  "Verbo",
  "Xingamento de vó",
];

export const ADEDONHA_DEFAULT_CATEGORIES = [
  "Nome",
  "Animal",
  "Parte do corpo humano",
  "Lugar (país, cidade, estado)",
  "Fruta",
  "Objeto",
];

export const ADEDONHA_LIMITS = {
  minPlayers: 2,
  minCategories: 1,
  maxCategories: 12,
  minRounds: 1,
  maxRounds: 10,
  defaultRounds: 3,
  maxCategoryLength: 30,
  maxAnswerLength: 40,
  stopCountdownMs: 3000,
  /** Tempos do modo Relâmpago, em segundos. */
  lightningOptions: [45, 60, 90, 120],
  defaultLightningSeconds: 60,
} as const;

/** `empty` só vale no Hardcore (categoria em branco tira pontos). */
export const POINTS = { unique: 10, repeated: 5, hardcoreEmpty: -5 } as const;

/** Regras extras que o anfitrião liga na configuração. Dá para combinar. */
export type AdedonhaRule = "hardcore" | "lightning" | "hardLetters";

export const ADEDONHA_RULES: { id: AdedonhaRule; name: string; description: string }[] = [
  { id: "hardcore", name: "Hardcore", description: "Repetida vale 0, não tem \"Não sei\" e categoria em branco tira 5 pontos." },
  { id: "lightning", name: "Relâmpago", description: "Sem STOP: a rodada acaba para todos quando o tempo zerar." },
  { id: "hardLetters", name: "Letras difíceis", description: "K, Q, W, X, Y e Z entram no sorteio, e a rodada com elas vale o dobro." },
];

// Letras difíceis (K, Q, W, X, Y, Z) só entram com a regra "Letras difíceis".
export const ADEDONHA_LETTERS = "ABCDEFGHIJLMNOPRSTUV".split("");
export const ADEDONHA_HARD_LETTERS = "KQWXYZ".split("");

/** Rodada com letra difícil vale o dobro. */
export const letterMultiplier = (letter: string) => (ADEDONHA_HARD_LETTERS.includes(letter) ? 2 : 1);

/** Quantas letras sorteadas a sala lembra entre uma partida e outra, para não repetir tão cedo. */
export const LETTER_MEMORY = 12;

/**
 * Sorteia a letra da rodada. Letra que já saiu nesta partida não volta (até acabarem as letras).
 * Letra das partidas anteriores pode voltar, mas com menos chance quanto mais recente ela for:
 * a que acabou de sair tem ~10% da chance de uma que não saiu, e a chance vai subindo até o normal.
 * `recent` vai da mais antiga para a mais nova.
 */
export function drawLetter(usedThisMatch: string[], recent: string[], hardLetters = false, random = Math.random) {
  const letters = hardLetters ? [...ADEDONHA_LETTERS, ...ADEDONHA_HARD_LETTERS] : ADEDONHA_LETTERS;
  let pool = letters.filter((l) => !usedThisMatch.includes(l));
  if (pool.length === 0) pool = letters;
  const weights = pool.map((l) => {
    const i = recent.lastIndexOf(l);
    if (i < 0) return 1;
    const age = recent.length - 1 - i; // 0 = a última que saiu
    return 0.1 + (0.9 * age) / LETTER_MEMORY;
  });
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

export type AdedonhaStage = "setup" | "answering" | "stopping" | "voting" | "round-results" | "final";

export type AnswerStatus = "unique" | "repeated" | "empty" | "wrong-letter" | "rejected";

export type AnswerResult = { status: AnswerStatus; points: number };

/** Resumo de uma rodada já pontuada, usado na revelação do ranking final. */
export type RoundSummary = {
  round: number;
  letter: string;
  points: Record<string, number>;
  /** Respostas únicas (que valeram 10) de cada jogador, para mostrar no resumo da melhor rodada. */
  highlights: Record<string, string[]>;
};

export type AdedonhaState = {
  stage: AdedonhaStage;
  config: {
    categories: string[];
    custom: string[];
    rounds: number;
    /** Regras extras (opcionais: salas salvas antes delas não têm). */
    hardcore?: boolean;
    lightning?: boolean;
    lightningSeconds?: number;
    hardLetters?: boolean;
  };
  ready: string[];
  round: number;
  letter: string | null;
  usedLetters: string[];
  /** Últimas letras sorteadas na sala, atravessando partidas (a mais nova no fim). Diminui a chance de repetir. */
  recentLetters?: string[];
  /** Quem joga a rodada atual (quem chega no meio entra na próxima). */
  participants: string[];
  /** Respostas por jogador, na ordem das categorias. Na visão do celular, só as próprias até o STOP. */
  answers: Record<string, string[]>;
  /** Categorias em que o jogador apertou "Não sei" (índices). Até o STOP, só as próprias. */
  passed: Record<string, number[]>;
  /** Quantas categorias cada jogador já resolveu, preenchendo ou passando (sempre público). */
  progress: Record<string, number>;
  /** Quem gritou STOP. null com a rodada parando: acabou o tempo do Relâmpago (ou o anfitrião encerrou). */
  stoppedBy: string | null;
  stopAt: number | null;
  /** Relâmpago: quando a rodada acaba. */
  endsAt?: number | null;
  /** Relógio do servidor no envio, para o cronômetro ficar igual em todos os celulares. */
  serverNow?: number;
  votingIndex: number;
  /** `${categoria}:${jogador}` -> quem votou que a resposta NÃO vale. */
  rejections: Record<string, string[]>;
  votesDone: string[];
  results: Record<string, AnswerResult[]> | null;
  roundPoints: Record<string, number>;
  totals: Record<string, number>;
  history: RoundSummary[];
};

export type AdedonhaAction =
  | { type: "toggle-category"; name: string }
  | { type: "add-category"; name: string }
  | { type: "set-rounds"; rounds: number }
  | { type: "set-rule"; rule: AdedonhaRule; on: boolean }
  | { type: "set-lightning-seconds"; seconds: number }
  | { type: "ready"; ready: boolean }
  | { type: "answer"; index: number; text: string }
  | { type: "pass"; index: number; passed: boolean }
  | { type: "stop" }
  | { type: "force-stop" }
  | { type: "reject"; target: string; reject: boolean }
  | { type: "vote-done" }
  | { type: "force-next" }
  | { type: "next-round" }
  | { type: "restart" };

/** "  São   Paulo! " -> "sao paulo". Usado para comparar respostas iguais e checar a letra. */
export function normalizeAnswer(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Tira o plural de uma palavra já normalizada, para "Bananas" e "Banana" contarem como a mesma resposta.
 * Não precisa acertar o singular de verdade ("lápis" vira "lapi"): só precisa dar o mesmo resultado
 * para o singular e o plural da mesma palavra.
 */
function singularWord(w: string) {
  if (w.length < 4) return w; // "mas", "pes", "nos"... curtas demais para mexer
  if (/(oes|aes|aos)$/.test(w)) return w.slice(0, -3) + "ao"; // limões, pães, mãos
  if (w.endsWith("ns")) return w.slice(0, -2) + "m"; // trens, nuvens
  if (/[aeou]is$/.test(w)) return w.slice(0, -2) + "l"; // animais, papéis, lençóis, azuis
  if (/[rzs]es$/.test(w)) return w.slice(0, -2); // flores, luzes, ingleses
  if (w.endsWith("s")) return w.slice(0, -1); // bananas, gatos
  return w;
}

/** Chave para comparar respostas: normalizada e sem plural em nenhuma palavra. */
export function answerKey(text: string) {
  return normalizeAnswer(text).split(" ").map(singularWord).join(" ");
}

export function startsWithLetter(text: string, letter: string) {
  return normalizeAnswer(text).startsWith(letter.toLowerCase());
}

export const rejectionKey = (category: number, playerId: string) => `${category}:${playerId}`;

/**
 * Pontua uma categoria. `isRejected` diz se a maioria votou contra a resposta.
 * Respostas válidas únicas valem 10. Respostas válidas que aparecem igual para mais de um jogador valem 5.
 * Singular e plural contam como iguais ("Gato" e "Gatos" são a mesma resposta).
 * Letra difícil dobra os pontos. No Hardcore, repetida vale 0 e em branco tira 5 (o dobro não vale para a perda).
 */
export function scoreCategory(
  answers: Record<string, string>,
  letter: string,
  isRejected: (playerId: string) => boolean,
  rules: { hardcore?: boolean } = {},
): Record<string, AnswerResult> {
  const mult = letterMultiplier(letter);
  const out: Record<string, AnswerResult> = {};
  const valid: Record<string, string> = {};

  for (const [id, raw] of Object.entries(answers)) {
    const norm = normalizeAnswer(raw);
    if (!norm) out[id] = { status: "empty", points: rules.hardcore ? POINTS.hardcoreEmpty : 0 };
    else if (!norm.startsWith(letter.toLowerCase())) out[id] = { status: "wrong-letter", points: 0 };
    else if (isRejected(id)) out[id] = { status: "rejected", points: 0 };
    else valid[id] = answerKey(raw);
  }

  const counts = new Map<string, number>();
  for (const norm of Object.values(valid)) counts.set(norm, (counts.get(norm) ?? 0) + 1);
  for (const [id, norm] of Object.entries(valid)) {
    out[id] =
      counts.get(norm)! > 1
        ? { status: "repeated", points: rules.hardcore ? 0 : POINTS.repeated * mult }
        : { status: "unique", points: POINTS.unique * mult };
  }
  return out;
}
