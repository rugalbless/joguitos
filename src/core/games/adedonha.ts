import {
  ADEDONHA_DEFAULT_CATEGORIES,
  LETTER_MEMORY,
  ADEDONHA_LIMITS as L,
  type AdedonhaAction,
  type AdedonhaState,
  type AnswerResult,
  drawLetter,
  rejectionKey,
  scoreCategory,
} from "../../shared/games/adedonha";
import type { GameContext, ServerGame } from "./types";

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(n)));

export const adedonha: ServerGame<AdedonhaState, AdedonhaAction> = {
  setup(_ctx, memory) {
    const s = freshState({ categories: [...ADEDONHA_DEFAULT_CATEGORIES], custom: [], rounds: L.defaultRounds });
    const recent = (memory as { recentLetters?: unknown } | undefined)?.recentLetters;
    if (Array.isArray(recent)) s.recentLetters = recent.filter((l): l is string => typeof l === "string").slice(-LETTER_MEMORY);
    return s;
  },

  chatPaused: (s) => s.stage === "answering" || s.stage === "stopping",

  remember(s) {
    return { recentLetters: s.recentLetters ?? [] };
  },

  action(s, me, a, ctx) {
    const isHost = ctx.hostId === me;
    const plays = s.participants.includes(me);
    s.passed ??= {}; // salas salvas antes do "Não sei" existir

    switch (a.type) {
      // ---------- configuração ----------
      case "toggle-category": {
        if (s.stage !== "setup") return;
        if (!isHost) return "Só o anfitrião muda as configurações.";
        const i = s.config.categories.indexOf(a.name);
        if (i >= 0) {
          if (s.config.categories.length <= L.minCategories) return "Precisa ter pelo menos uma categoria.";
          s.config.categories.splice(i, 1);
        } else {
          if (s.config.categories.length >= L.maxCategories) return `No máximo ${L.maxCategories} categorias.`;
          s.config.categories.push(a.name);
        }
        s.ready = [];
        return;
      }
      case "add-category": {
        if (s.stage !== "setup") return;
        if (!isHost) return "Só o anfitrião muda as configurações.";
        const name = a.name.trim().replace(/\s+/g, " ").slice(0, L.maxCategoryLength);
        if (!name) return;
        if (s.config.categories.length >= L.maxCategories) return `No máximo ${L.maxCategories} categorias.`;
        if (s.config.categories.some((c) => c.toLowerCase() === name.toLowerCase())) return "Essa categoria já está na lista.";
        if (!s.config.custom.includes(name)) s.config.custom.push(name);
        s.config.categories.push(name);
        s.ready = [];
        return;
      }
      case "set-rounds": {
        if (s.stage !== "setup") return;
        if (!isHost) return "Só o anfitrião muda as configurações.";
        s.config.rounds = clamp(a.rounds, L.minRounds, L.maxRounds);
        s.ready = [];
        return;
      }
      case "set-rule": {
        if (s.stage !== "setup") return;
        if (!isHost) return "Só o anfitrião muda as configurações.";
        if (a.rule !== "hardcore" && a.rule !== "lightning" && a.rule !== "hardLetters") return;
        s.config[a.rule] = !!a.on;
        if (a.rule === "lightning") s.config.lightningSeconds ??= L.defaultLightningSeconds;
        s.ready = [];
        return;
      }
      case "set-lightning-seconds": {
        if (s.stage !== "setup") return;
        if (!isHost) return "Só o anfitrião muda as configurações.";
        if (!(L.lightningOptions as readonly number[]).includes(a.seconds)) return;
        s.config.lightningSeconds = a.seconds;
        s.ready = [];
        return;
      }
      case "ready": {
        if (s.stage !== "setup") return;
        s.ready = s.ready.filter((id) => id !== me);
        if (a.ready) s.ready.push(me);
        maybeStart(s, ctx);
        return;
      }

      // ---------- respondendo ----------
      case "answer": {
        // Aceita também durante a contagem do STOP: é quando os celulares mandam o que estava digitado.
        if ((s.stage !== "answering" && s.stage !== "stopping") || !plays) return;
        if (!(a.index >= 0 && a.index < s.config.categories.length)) return;
        const mine = s.answers[me];
        mine[a.index] = String(a.text).slice(0, L.maxAnswerLength);
        // Escreveu algo numa categoria que tinha passado: deixa de ser "Não sei".
        if (mine[a.index].trim()) s.passed[me] = (s.passed[me] ?? []).filter((i) => i !== a.index);
        updateProgress(s, me);
        return;
      }
      case "pass": {
        if ((s.stage !== "answering" && s.stage !== "stopping") || !plays) return;
        if (s.config.hardcore && a.passed) return "No Hardcore não tem \"Não sei\".";
        if (!(a.index >= 0 && a.index < s.config.categories.length)) return;
        const list = (s.passed[me] ?? []).filter((i) => i !== a.index);
        if (a.passed) {
          list.push(a.index);
          s.answers[me][a.index] = "";
        }
        s.passed[me] = list;
        updateProgress(s, me);
        return;
      }
      case "stop": {
        if (s.stage !== "answering" || !plays) return;
        if (s.config.lightning) return "No Relâmpago quem para a rodada é o cronômetro.";
        if (s.progress[me] < s.config.categories.length) return "Responda ou passe todas as categorias antes de gritar STOP!";
        beginStop(s, me, ctx);
        return;
      }
      case "force-stop": {
        if (s.stage !== "answering") return;
        if (!isHost) return "Só o anfitrião encerra a rodada.";
        beginStop(s, me, ctx);
        return;
      }

      // ---------- votação ----------
      case "reject": {
        if (s.stage !== "voting" || !plays || a.target === me || !s.participants.includes(a.target)) return;
        const key = rejectionKey(s.votingIndex, a.target);
        const list = (s.rejections[key] ?? []).filter((id) => id !== me);
        if (a.reject) list.push(me);
        s.rejections[key] = list;
        s.votesDone = s.votesDone.filter((id) => id !== me); // mudou o voto: precisa confirmar de novo
        return;
      }
      case "vote-done": {
        if (s.stage !== "voting" || !plays) return;
        if (!s.votesDone.includes(me)) s.votesDone.push(me);
        maybeAdvanceVoting(s, ctx);
        return;
      }
      case "force-next": {
        if (s.stage !== "voting") return;
        if (!isHost) return "Só o anfitrião pula a votação.";
        advanceVoting(s, ctx);
        return;
      }

      // ---------- entre rodadas ----------
      case "next-round": {
        if (s.stage !== "round-results") return;
        if (!isHost) return "Só o anfitrião avança.";
        if (s.round >= s.config.rounds) s.stage = "final";
        else startRound(s, ctx);
        return;
      }
      case "restart": {
        if (s.stage !== "final") return;
        if (!isHost) return "Só o anfitrião reinicia.";
        // A memória de letras atravessa partidas: quem joga de novo não pega as mesmas letras.
        Object.assign(s, freshState(s.config), { recentLetters: s.recentLetters ?? [] });
        return;
      }
    }
  },

  tick(s, ctx) {
    if (s.stage === "answering" && s.endsAt && ctx.now >= s.endsAt) {
      beginStop(s, null, ctx);
      return;
    }
    if (s.stage === "stopping" && s.stopAt !== null && ctx.now >= s.stopAt) {
      s.stage = "voting";
      s.votingIndex = 0;
      s.votesDone = [];
    }
  },

  playersChanged(s, ctx) {
    if (s.stage === "setup") maybeStart(s, ctx);
    if (s.stage === "answering") joinLate(s, ctx);
    if (s.stage === "voting") maybeAdvanceVoting(s, ctx);
  },

  view(s, me, ctx) {
    // Até o STOP, cada celular só vê as próprias respostas.
    if (s.stage === "answering" || s.stage === "stopping") {
      return {
        ...s,
        serverNow: ctx.now,
        answers: s.answers[me] ? { [me]: s.answers[me] } : {},
        passed: s.passed[me] ? { [me]: s.passed[me] } : {},
      };
    }
    return { ...s, serverNow: ctx.now };
  },
};

function freshState(config: AdedonhaState["config"]): AdedonhaState {
  return {
    stage: "setup",
    config,
    ready: [],
    round: 0,
    letter: null,
    usedLetters: [],
    recentLetters: [],
    participants: [],
    answers: {},
    passed: {},
    progress: {},
    stoppedBy: null,
    stopAt: null,
    endsAt: null,
    votingIndex: 0,
    rejections: {},
    votesDone: [],
    results: null,
    roundPoints: {},
    totals: {},
    history: [],
  };
}

function connectedIds(ctx: GameContext) {
  return ctx.players.filter((p) => ctx.isConnected(p.id)).map((p) => p.id);
}

function maybeStart(s: AdedonhaState, ctx: GameContext) {
  const online = connectedIds(ctx);
  if (online.length >= L.minPlayers && online.every((id) => s.ready.includes(id))) startRound(s, ctx);
}

function startRound(s: AdedonhaState, ctx: GameContext) {
  const letter = drawLetter(s.usedLetters, s.recentLetters ?? [], !!s.config.hardLetters);
  s.recentLetters = [...(s.recentLetters ?? []), letter].slice(-LETTER_MEMORY);

  s.participants = connectedIds(ctx);
  s.round += 1;
  s.letter = letter;
  s.usedLetters.push(letter);
  s.answers = Object.fromEntries(s.participants.map((id) => [id, s.config.categories.map(() => "")]));
  s.passed = Object.fromEntries(s.participants.map((id) => [id, []]));
  s.progress = Object.fromEntries(s.participants.map((id) => [id, 0]));
  s.stoppedBy = null;
  s.stopAt = null;
  s.endsAt = s.config.lightning ? ctx.now + (s.config.lightningSeconds ?? L.defaultLightningSeconds) * 1000 : null;
  if (s.endsAt) ctx.setTimer(s.endsAt);
  s.votingIndex = 0;
  s.rejections = {};
  s.votesDone = [];
  s.results = null;
  s.roundPoints = {};
  for (const id of s.participants) s.totals[id] ??= 0;
  s.stage = "answering";
}

/**
 * Quem conecta (ou volta, ex.: saiu um instante pro WhatsApp e a rodada seguinte começou
 * nesse meio-tempo) enquanto ainda dá pra responder entra na rodada, com menos tempo.
 */
function joinLate(s: AdedonhaState, ctx: GameContext) {
  for (const id of connectedIds(ctx)) {
    if (s.participants.includes(id)) continue;
    s.participants.push(id);
    s.answers[id] = s.config.categories.map(() => "");
    s.passed[id] = [];
    s.progress[id] = 0;
    s.totals[id] ??= 0;
  }
}

/** Resolvidas = preenchidas ou marcadas como "Não sei". */
function updateProgress(s: AdedonhaState, id: string) {
  const passed = s.passed[id] ?? [];
  s.progress[id] = s.answers[id].filter((t, i) => t.trim() || passed.includes(i)).length;
}

function beginStop(s: AdedonhaState, by: string | null, ctx: GameContext) {
  s.stage = "stopping";
  s.stoppedBy = by;
  s.endsAt = null;
  s.stopAt = ctx.now + L.stopCountdownMs;
  ctx.setTimer(s.stopAt);
}

function maybeAdvanceVoting(s: AdedonhaState, ctx: GameContext) {
  const voters = s.participants.filter((id) => ctx.isConnected(id));
  if (voters.every((id) => s.votesDone.includes(id))) advanceVoting(s, ctx);
}

function advanceVoting(s: AdedonhaState, ctx: GameContext) {
  s.votesDone = [];
  if (s.votingIndex < s.config.categories.length - 1) {
    s.votingIndex += 1;
  } else {
    scoreRound(s, ctx);
  }
}

function scoreRound(s: AdedonhaState, ctx: GameContext) {
  const letter = s.letter!;
  // A resposta é anulada se mais da metade dos OUTROS jogadores votar contra.
  const others = Math.max(1, s.participants.length - 1);
  const results: Record<string, AnswerResult[]> = {};
  for (const id of s.participants) results[id] = [];

  s.config.categories.forEach((_, cat) => {
    const answers = Object.fromEntries(s.participants.map((id) => [id, s.answers[id]?.[cat] ?? ""]));
    const scored = scoreCategory(
      answers,
      letter,
      (id) => (s.rejections[rejectionKey(cat, id)]?.length ?? 0) > others / 2,
      { hardcore: s.config.hardcore },
    );
    for (const id of s.participants) results[id][cat] = scored[id];
  });

  s.results = results;
  s.roundPoints = {};
  for (const id of s.participants) {
    const pts = results[id].reduce((sum, r) => sum + r.points, 0);
    s.roundPoints[id] = pts;
    s.totals[id] = (s.totals[id] ?? 0) + pts;
    ctx.addScore(id, pts);
  }
  (s.history ??= []).push({
    round: s.round,
    letter,
    points: { ...s.roundPoints },
    highlights: Object.fromEntries(
      s.participants.map((id) => [
        id,
        results[id].flatMap((r, cat) => (r.status === "unique" ? [s.answers[id][cat].trim()] : [])),
      ]),
    ),
  });
  s.stage = "round-results";
}
