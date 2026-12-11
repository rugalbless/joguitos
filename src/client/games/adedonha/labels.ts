import type { AnswerResult, AnswerStatus } from "../../../shared/games/adedonha";

const STYLE: Record<AnswerStatus, string> = {
  unique: "bg-sage-soft text-ink",
  repeated: "bg-mustard-soft text-ink",
  empty: "bg-surface-2 text-muted",
  "wrong-letter": "bg-plum-soft text-plum",
  rejected: "bg-plum-soft text-plum",
};

/** Selo de cada resposta no resultado. Os pontos vêm do servidor (mudam com Hardcore e letra difícil). */
export function statusLabel(r: AnswerResult) {
  const pts = r.points > 0 ? `+${r.points}` : r.points < 0 ? `${r.points}` : "";
  const text = {
    unique: pts,
    repeated: `${pts || "0"} repetida`,
    empty: pts ? `${pts} em branco` : "em branco",
    "wrong-letter": "letra errada",
    rejected: "anulada",
  }[r.status];
  return { text, className: r.status === "empty" && r.points < 0 ? "bg-plum-soft text-plum" : STYLE[r.status] };
}
