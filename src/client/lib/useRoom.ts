import usePartySocket from "partysocket/react";
import { useCallback, useEffect, useState } from "react";
import type { ChatMessage, ClientMessage, RoomState, ServerMessage } from "../../shared/protocol";
import { LIMITS } from "../../shared/protocol";
import type { Profile } from "./profile";

export type ConnectionStatus = "connecting" | "open" | "closed" | "kicked";

/** Conecta na sala em tempo real. Entra automaticamente quando o perfil tem nome. */
export function useRoom(code: string, profile: Profile) {
  const [state, setState] = useState<RoomState | null>(null);
  const [game, setGame] = useState<unknown>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  /** Só as mensagens que chegaram agora (não o histórico de quando conectou), para os avisos na tela. */
  const [chatIncoming, setChatIncoming] = useState<{ seq: number; messages: ChatMessage[] }>({ seq: 0, messages: [] });

  const socket = usePartySocket({
    party: "room",
    room: code,
    id: profile.id,
    enabled: status !== "kicked",
    // O "join" é enviado pelo efeito abaixo sempre que a conexão (re)abre.
    onOpen() {
      setStatus("open");
    },
    onClose() {
      setStatus((s) => (s === "kicked" ? s : "closed"));
    },
    onMessage(event) {
      const msg = JSON.parse(event.data as string) as ServerMessage;
      if (msg.type === "state") {
        setState(msg.state);
        setGame(msg.game);
      }
      else if (msg.type === "error") setError(msg.message);
      else if (msg.type === "kicked") setStatus("kicked");
      else if (msg.type === "chat") {
        if (msg.reset) setChat(msg.messages);
        else {
          setChat((c) => [...c, ...msg.messages].slice(-LIMITS.chatHistory));
          setChatIncoming((i) => ({ seq: i.seq + 1, messages: msg.messages }));
        }
      }
    },
  });

  const send = useCallback(
    (msg: ClientMessage) => {
      setError(null);
      socket.send(JSON.stringify(msg));
    },
    [socket],
  );

  // Entra (ou atualiza nome/avatar) quando o perfil muda com a conexão aberta.
  useEffect(() => {
    if (status === "open" && profile.name) {
      send({ type: "join", name: profile.name, avatar: profile.avatar, handle: profile.handle });
    }
  }, [status, profile.name, profile.avatar, profile.handle, send]);

  // Erros somem sozinhos.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const me = state?.players.find((p) => p.id === profile.id) ?? null;
  const isHost = !!state && state.hostId === profile.id;

  /** Atalho para mandar uma ação do jogo atual. */
  const sendGame = useCallback((action: unknown) => send({ type: "game", action }), [send]);

  return { state, game, status, error, send, sendGame, me, isHost, chat, chatIncoming };
}

export type RoomApi = ReturnType<typeof useRoom>;
