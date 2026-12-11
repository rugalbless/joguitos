import { getGame } from "../shared/games";
import {
  type ChatMessage,
  type ClientMessage,
  cleanHandle,
  isValidAvatar,
  LIMITS,
  type Player,
  type RoomState,
  type ServerMessage,
} from "../shared/protocol";
import { SERVER_GAMES } from "./games";
import type { GameContext } from "./games/types";

// O "cérebro" de uma sala, sem saber onde está rodando. Quem hospeda a sala
// (o Durable Object na Cloudflare ou um servidor local na rede do celular)
// entrega as conexões, guarda o estado e dispara o timer; as regras ficam todas aqui.

/** Uma conexão WebSocket de um jogador. `id` é o id fixo do celular. */
export interface RoomConnection {
  readonly id: string;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

/** O que a sala precisa de quem a hospeda. */
export interface RoomHost {
  /** Todas as conexões abertas agora. */
  connections(): Iterable<RoomConnection>;
  /** Guarda o estado (para sobreviver à hibernação ou a um reinício). */
  save(snapshot: RoomSnapshot): Promise<void> | void;
  /** Chama `alarm()` no horário indicado. Uma chamada nova substitui a anterior. */
  setAlarm(at: number): void;
  /** Para registrar erros inesperados. */
  logError(message: string, error: unknown): void;
}

/** O que precisa ser guardado para a sala voltar do mesmo jeito. */
export type RoomSnapshot = {
  state: RoomState;
  game: unknown;
  /** O que cada jogo guarda de uma partida para a próxima (ex.: letras que já saíram na adedonha). */
  memory?: Record<string, unknown>;
  chat?: ChatMessage[];
};

export class RoomCore {
  state: RoomState;
  /** Estado privado do jogo atual (só existe para jogos com lógica no servidor). */
  game: unknown;
  private memory: Record<string, unknown>;
  private chat: ChatMessage[];
  /** Horários das últimas mensagens de cada um, para o limite de frequência (não precisa sobreviver à hibernação). */
  private chatTimes = new Map<string, number[]>();

  constructor(
    private host: RoomHost,
    code: string,
    saved?: Partial<RoomSnapshot>,
  ) {
    this.state = saved?.state ?? {
      code,
      hostId: null,
      players: [],
      phase: "lobby",
      gameId: null,
      round: 0,
    };
    this.game = saved?.game ?? null;
    this.memory = saved?.memory ?? {};
    this.chat = saved?.chat ?? [];
  }

  connect(connection: RoomConnection) {
    this.sendState(connection);
    this.sendTo(connection, { type: "chat", messages: this.chat, reset: true });
  }

  async message(connection: RoomConnection, raw: string) {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      return this.sendTo(connection, { type: "error", message: "Mensagem inválida." });
    }

    if (msg.type === "chat") {
      const error = await this.chatMessage(connection.id, msg.text);
      if (error) this.sendTo(connection, { type: "error", message: error });
      return;
    }

    const error = this.handle(connection.id, msg);
    if (error) return this.sendTo(connection, { type: "error", message: error });
    await this.commit();
  }

  async close(connection: RoomConnection) {
    // O mesmo jogador pode ter outra aba/conexão aberta.
    const stillHere = [...this.host.connections()].some(
      (c) => c.id === connection.id && c !== connection,
    );
    const player = this.findPlayer(connection.id);
    if (!player || stillHere) return;

    player.connected = false;
    if (this.state.hostId === player.id) {
      // Passa o "controle remoto" pra quem chegou primeiro e ainda está conectado.
      const next = this.sortedPlayers().find((p) => p.connected);
      if (next) this.state.hostId = next.id;
    }
    this.serverGame()?.playersChanged?.(this.game, this.gameContext());
    await this.commit();
  }

  async alarm() {
    this.serverGame()?.tick?.(this.game, this.gameContext());
    await this.commit();
  }

  /** Aplica a mensagem ao estado. Retorna uma mensagem de erro, ou nada se deu certo. */
  private handle(playerId: string, msg: ClientMessage): string | void {
    const isHost = this.state.hostId === playerId;

    switch (msg.type) {
      case "join": {
        const name = msg.name.trim().slice(0, LIMITS.maxNameLength);
        if (!name) return "Escolha um nome.";
        if (!isValidAvatar(msg.avatar)) return "Essa foto não deu certo. Tenta outra?";
        const existing = this.findPlayer(playerId);
        if (existing) {
          Object.assign(existing, { name, avatar: msg.avatar, handle: cleanHandle(msg.handle), connected: true });
        } else {
          if (this.state.players.length >= LIMITS.maxPlayers) return "A sala está cheia.";
          this.state.players.push({
            id: playerId,
            name,
            avatar: msg.avatar,
            handle: cleanHandle(msg.handle),
            score: 0,
            connected: true,
            joinedAt: Date.now(),
          });
        }
        const host = this.findPlayer(this.state.hostId);
        if (!host || !host.connected) this.state.hostId = playerId;
        this.serverGame()?.playersChanged?.(this.game, this.gameContext());
        return;
      }

      case "select-game": {
        if (!isHost) return "Só o anfitrião escolhe o jogo.";
        const game = getGame(msg.gameId);
        if (!game || game.status !== "available") return "Esse jogo ainda não está disponível.";
        this.state.gameId = game.id;
        return;
      }

      case "start": {
        if (!isHost) return "Só o anfitrião começa o jogo.";
        const game = getGame(this.state.gameId);
        if (!game) return "Escolha um jogo primeiro.";
        const online = this.state.players.filter((p) => p.connected).length;
        if (online < game.minPlayers) return `Esse jogo precisa de pelo menos ${game.minPlayers} pessoas.`;
        this.state.phase = "playing";
        this.state.round += 1;
        this.rememberGame();
        this.game = SERVER_GAMES[game.id]?.setup(this.gameContext(), this.memory[game.id]) ?? null;
        return;
      }

      case "game": {
        const sg = this.serverGame();
        if (this.state.phase !== "playing" || !sg) return;
        if (!this.findPlayer(playerId)) return "Entre na sala primeiro.";
        if (typeof msg.action !== "object" || msg.action === null) return "Ação inválida.";
        try {
          return sg.action(this.game, playerId, msg.action, this.gameContext());
        } catch (e) {
          this.host.logError("game action failed", e);
          return "Não deu pra fazer isso.";
        }
      }

      case "end-game":
        if (!isHost) return "Só o anfitrião encerra o jogo.";
        this.state.phase = "results";
        return;

      case "back-to-lobby":
        if (!isHost) return "Só o anfitrião volta pro lobby.";
        this.rememberGame();
        this.state.phase = "lobby";
        this.game = null;
        return;

      case "reset-scores":
        if (!isHost) return "Só o anfitrião zera o placar.";
        for (const p of this.state.players) p.score = 0;
        return;

      case "make-host": {
        if (!isHost) return "Só o anfitrião passa a coroa.";
        const target = this.findPlayer(msg.playerId);
        if (!target) return "Essa pessoa não está mais na sala.";
        if (!target.connected) return "Essa pessoa está desconectada.";
        this.state.hostId = target.id;
        return;
      }

      case "kick": {
        if (!isHost) return "Só o anfitrião remove jogadores.";
        if (msg.playerId === playerId) return;
        this.state.players = this.state.players.filter((p) => p.id !== msg.playerId);
        for (const c of this.host.connections()) {
          if (c.id === msg.playerId) {
            this.sendTo(c, { type: "kicked" });
            c.close(4000, "kicked");
          }
        }
        this.serverGame()?.playersChanged?.(this.game, this.gameContext());
        return;
      }

      default:
        return "Ação desconhecida.";
    }
  }

  /** Mensagem nova no chat: valida, guarda e manda só ela para todo mundo (sem reenviar a sala inteira). */
  private async chatMessage(playerId: string, raw: unknown): Promise<string | void> {
    const player = this.findPlayer(playerId);
    if (!player) return "Entre na sala primeiro.";
    if (typeof raw !== "string") return;
    const text = raw.replace(/\s+/g, " ").trim().slice(0, LIMITS.maxChatLength);
    if (!text) return;
    if (this.chatPaused()) return "O chat volta quando a rodada acabar.";

    const now = Date.now();
    const recent = (this.chatTimes.get(playerId) ?? []).filter((t) => now - t < LIMITS.chatWindowMs);
    if (recent.length >= LIMITS.chatBurst) return "Calma! Espera uns segundinhos.";
    this.chatTimes.set(playerId, [...recent, now]);

    const message: ChatMessage = {
      id: `${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      playerId,
      name: player.name,
      text,
      at: now,
    };
    this.chat = [...this.chat, message].slice(-LIMITS.chatHistory);
    await this.host.save(this.snapshot());
    for (const c of this.host.connections()) this.sendTo(c, { type: "chat", messages: [message] });
  }

  private chatPaused() {
    return !!this.serverGame()?.chatPaused?.(this.game);
  }

  /** Guarda a memória do jogo atual antes de ele ser descartado. */
  private rememberGame() {
    const sg = this.serverGame();
    if (sg?.remember && this.state.gameId) this.memory[this.state.gameId] = sg.remember(this.game);
  }

  private serverGame() {
    if (this.state.phase !== "playing" || !this.game || !this.state.gameId) return undefined;
    return SERVER_GAMES[this.state.gameId];
  }

  private gameContext(): GameContext {
    return {
      now: Date.now(),
      hostId: this.state.hostId,
      players: this.state.players,
      isConnected: (id) => this.findPlayer(id)?.connected ?? false,
      addScore: (id, points) => {
        const p = this.findPlayer(id);
        if (p) p.score += points;
      },
      setTimer: (at) => this.host.setAlarm(at),
    };
  }

  private findPlayer(id: string | null): Player | undefined {
    return this.state.players.find((p) => p.id === id);
  }

  private sortedPlayers() {
    return [...this.state.players].sort((a, b) => a.joinedAt - b.joinedAt);
  }

  private async commit() {
    await this.host.save(this.snapshot());
    for (const c of this.host.connections()) this.sendState(c);
  }

  private snapshot(): RoomSnapshot {
    return { state: this.state, game: this.game, memory: this.memory, chat: this.chat };
  }

  /** Cada conexão recebe a sala + a SUA visão do jogo. */
  private sendState(connection: RoomConnection) {
    const sg = this.serverGame();
    const game = sg ? sg.view(this.game, connection.id, this.gameContext()) : null;
    this.sendTo(connection, { type: "state", state: { ...this.state, chatPaused: this.chatPaused() }, game });
  }

  private sendTo(connection: RoomConnection, msg: ServerMessage) {
    connection.send(JSON.stringify(msg));
  }
}
