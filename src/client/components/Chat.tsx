import { type FormEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LIMITS, type ChatMessage, type Player } from "../../shared/protocol";
import type { RoomApi } from "../lib/useRoom";
import { Emoji } from "./Emoji";
import { Avatar, cx } from "./ui";

const TOAST_MS = 5000;
const MAX_TOASTS = 3;

type Props = { room: RoomApi & { state: NonNullable<RoomApi["state"]> }; meId: string };

/**
 * Chat da sala: botão flutuante no canto. Com ele fechado, as mensagens novas dos outros
 * aparecem por alguns segundos em cima do botão, então ninguém precisa abrir para acompanhar.
 * Durante as rodadas em que uma mensagem entregaria a resposta, o servidor trava o envio.
 */
export function Chat({ room, meId }: Props) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [toasts, setToasts] = useState<ChatMessage[]>([]);
  const player = (id: string) => room.state.players.find((p) => p.id === id);

  // Mensagem nova de outra pessoa: aviso na tela (se o chat estiver fechado) e contador.
  const { seq, messages } = room.chatIncoming;
  useEffect(() => {
    if (seq === 0 || open) return;
    const fresh = messages.filter((m) => m.playerId !== meId);
    if (fresh.length === 0) return;
    setUnread((n) => n + fresh.length);
    setToasts((t) => [...t, ...fresh].slice(-MAX_TOASTS));
    const ids = new Set(fresh.map((m) => m.id));
    const timer = setTimeout(() => setToasts((t) => t.filter((m) => !ids.has(m.id))), TOAST_MS);
    return () => clearTimeout(timer);
  }, [seq]);

  function show() {
    setOpen(true);
    setUnread(0);
    setToasts([]);
  }

  return (
    <>
      {!open && (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-20 flex flex-col items-end gap-2">
          {toasts.map((m) => (
            <button
              key={m.id}
              onClick={show}
              className="flex max-w-[min(20rem,calc(100vw-2rem))] animate-pop items-start gap-2 rounded-2xl border border-line bg-surface p-2.5 pr-3 text-left shadow-cozy"
            >
              <Avatar avatar={player(m.playerId)?.avatar ?? "❔"} size="sm" />
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-muted">{m.name}</span>
                <span className="line-clamp-3 text-sm font-semibold wrap-break-word">{m.text}</span>
              </span>
            </button>
          ))}
          <button
            onClick={show}
            aria-label={unread ? `Abrir chat (${unread} novas)` : "Abrir chat"}
            className="relative grid size-14 place-items-center rounded-full bg-accent text-2xl text-accent-ink shadow-cozy transition active:scale-95"
          >
            <Emoji e="💬" />
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full bg-ink px-1.5 text-xs font-extrabold tabular-nums text-bg">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </button>
        </div>
      )}
      {open && <ChatPanel room={room} meId={meId} player={player} onClose={() => setOpen(false)} />}
    </>
  );
}

function ChatPanel({
  room,
  meId,
  player,
  onClose,
}: Props & { player: (id: string) => Player | undefined; onClose: () => void }) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const paused = !!room.state.chatPaused;

  // Sempre mostra a mensagem mais recente.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [room.chat.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || paused) return;
    room.send({ type: "chat", text: t });
    setText("");
  }

  // Portal no body: um pai com animação (transform) prenderia o `fixed` dentro dele.
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-stage/70 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chat da sala"
        className="flex h-[75dvh] w-full max-w-md animate-[fade-up_0.3s_ease-out_both] flex-col rounded-t-blob bg-surface pb-[env(safe-area-inset-bottom)] shadow-cozy sm:h-[70dvh] sm:rounded-blob"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-lg font-bold">Chat da sala</h2>
          <button onClick={onClose} className="rounded-lg px-2 py-1 font-bold text-muted transition hover:bg-surface-2" aria-label="Fechar chat">
            Fechar
          </button>
        </div>

        <ol ref={listRef} className="flex flex-1 flex-col gap-2 overflow-y-auto px-4 py-3">
          {room.chat.length === 0 && (
            <li className="m-auto text-center text-sm text-muted">Ninguém falou nada ainda. Puxa assunto!</li>
          )}
          {room.chat.map((m, i) => {
            const mine = m.playerId === meId;
            // Mensagens seguidas da mesma pessoa não repetem nome e mascote.
            const first = room.chat[i - 1]?.playerId !== m.playerId;
            return (
              <li key={m.id} className={cx("flex items-end gap-2", mine && "flex-row-reverse", first && "mt-1")}>
                {!mine &&
                  (first ? (
                    <Avatar avatar={player(m.playerId)?.avatar ?? "❔"} size="sm" online={player(m.playerId)?.connected ?? false} />
                  ) : (
                    <span className="w-9 shrink-0" />
                  ))}
                <div
                  className={cx(
                    "max-w-[78%] rounded-2xl px-3 py-2 text-left",
                    mine ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink",
                  )}
                >
                  {!mine && first && <p className="text-xs font-bold text-muted">{m.name}</p>}
                  <p className="text-[15px] font-semibold wrap-break-word">{m.text}</p>
                </div>
              </li>
            );
          })}
        </ol>

        {paused ? (
          <p className="border-t border-line px-4 py-4 text-center text-sm font-semibold text-muted">
            Chat pausado durante a rodada, para ninguém soprar a resposta. Volta já já!
          </p>
        ) : (
          <form onSubmit={submit} className="flex gap-2 border-t border-line p-3">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={LIMITS.maxChatLength}
              placeholder="Escreva uma mensagem"
              enterKeyHint="send"
              autoFocus
              className="h-12 min-w-0 flex-1 rounded-2xl border-2 border-line bg-bg px-3 font-semibold outline-none placeholder:text-muted focus:border-accent"
            />
            <button
              type="submit"
              disabled={!text.trim()}
              className="h-12 rounded-2xl bg-accent px-4 font-display font-semibold text-accent-ink transition active:scale-95 disabled:bg-accent-soft disabled:text-muted"
            >
              Enviar
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
