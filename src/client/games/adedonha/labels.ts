import type { AnswerStatus } from "../../../shared/games/adedonha";

export const STATUS_LABEL: Record<AnswerStatus, { text: string; className: string }> = {
  unique: { text: "+10", className: "bg-sage-soft text-ink" },
  repeated: { text: "+5 repetida", className: "bg-mustard-soft text-ink" },
  empty: { text: "em branco", className: "bg-surface-2 text-muted" },
  "wrong-letter": { text: "letra errada", className: "bg-plum-soft text-plum" },
  rejected: { text: "anulada", className: "bg-plum-soft text-plum" },
};
