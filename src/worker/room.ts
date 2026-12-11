import { type Connection, Server, type WSMessage } from "partyserver";
import { RoomCore, type RoomHost, type RoomSnapshot } from "../core/room";
import type { ChatMessage, RoomState } from "../shared/protocol";

const STATE_KEY = "state";
const GAME_KEY = "game";
const MEMORY_KEY = "memory";
const CHAT_KEY = "chat";

// A sala hospedada na Cloudflare: um Durable Object por sala. As regras ficam em
// `src/core/room.ts`; aqui só ligamos o núcleo ao storage, ao alarme e aos WebSockets.
// Com hibernação ligada, o objeto "dorme" quando ninguém está mandando mensagem
// (não gasta cota grátis) e acorda chamando onStart de novo, por isso o estado
// é salvo no storage a cada mudança.
export class Room extends Server<Env> {
  static options = { hibernate: true };

  core!: RoomCore;

  async onStart() {
    const saved = await this.ctx.storage.get<RoomState>(STATE_KEY);
    const game = (await this.ctx.storage.get(GAME_KEY)) ?? null;
    const memory = await this.ctx.storage.get<Record<string, unknown>>(MEMORY_KEY);
    const chat = await this.ctx.storage.get<ChatMessage[]>(CHAT_KEY);
    const host: RoomHost = {
      connections: () => this.getConnections(),
      save: ({ state, game, memory, chat }: RoomSnapshot) =>
        this.ctx.storage.put({ [STATE_KEY]: state, [GAME_KEY]: game, [MEMORY_KEY]: memory ?? {}, [CHAT_KEY]: chat ?? [] }),
      setAlarm: (at) => void this.ctx.storage.setAlarm(at),
      logError: (message, error) => console.error(message, error),
    };
    this.core = new RoomCore(host, this.name, { state: saved, game, memory, chat });
  }

  onConnect(connection: Connection) {
    this.core.connect(connection);
  }

  onMessage(connection: Connection, raw: WSMessage) {
    return this.core.message(connection, typeof raw === "string" ? raw : new TextDecoder().decode(raw));
  }

  onClose(connection: Connection) {
    return this.core.close(connection);
  }

  onAlarm() {
    return this.core.alarm();
  }
}
