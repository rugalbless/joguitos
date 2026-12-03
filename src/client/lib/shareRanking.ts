// Gera o card do ranking final (estilo "cartaz") no próprio celular e abre a tela de compartilhar
// do aparelho. Dois formatos: "story" 1080×1920 (Instagram e WhatsApp) e "post" 1080×1080 (X e feed). Nada é enviado para o servidor. As cores são as da paleta retrô do
// site (fixas, para o card sair igual em qualquer tema).
import { isMascot, mascotUrl } from "../../shared/mascots";

export type ShareEntry = { name: string; avatar: string; score: number; place: number; handle?: string };

export type CardFormat = "story" | "post";

/**
 * Medidas de cada formato. No story, o conteúdo fica longe do topo e do rodapé (onde o Instagram põe a
 * interface e a barra de "Responder"). A lista ocupa o espaço entre `listTop` e `listBottom`: com pouca
 * gente as linhas crescem (até `maxGap`) e o bloco fica centralizado, sem buraco embaixo.
 */
const LAYOUTS = {
  story: {
    W: 1080, H: 1920, block: 700, logoY: 250, labelY: 480, titleY: 590, titleSize: 112, subY: 650,
    listTop: 740, listBottom: 1560, minGap: 140, maxGap: 215, maxRows: 5, footY: 1640,
  },
  post: {
    W: 1080, H: 1080, block: 390, logoY: 56, labelY: 222, titleY: 322, titleSize: 92, subY: 366,
    listTop: 410, listBottom: 990, minGap: 112, maxGap: 150, maxRows: 4, footY: 1036,
  },
} as const;
const C = {
  bg: "#dcc9a9",
  ink: "#1d1c1a",
  muted: "#5e5546",
  red: "#b83a2d",
  green: "#4e6851",
  cream: "#f4ead8",
  mustard: "#c99a4a",
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function avatarImage(avatar: string) {
  if (isMascot(avatar)) return loadImage(mascotUrl(avatar));
  if (avatar.startsWith("data:image/")) return loadImage(avatar);
  return Promise.resolve(null);
}

function circleImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, r: number, ring: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = C.cream;
  ctx.fill();
  if (img) {
    ctx.clip();
    ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.strokeStyle = ring;
  ctx.stroke();
}

/**
 * "joguitos" gigante de fundo no bloco vermelho, como textura de pôster: letras grandes, sobrepostas
 * e translúcidas nas cores da paleta, para não brigar com o título nem com o ranking.
 */
function backdropWord(ctx: CanvasRenderingContext2D, W: number, block: number, font: (s: number) => string) {
  const lines = ["jogui", "tos"];
  const tones = [C.cream, C.mustard, C.green, "#8c2a20"];
  const squeeze = 0.78; // letras mais juntas que o normal, para se sobreporem como no pôster
  const margin = 36;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, block);
  ctx.clip();
  // Maior tamanho em que as duas linhas cabem inteiras: na largura e na altura do bloco
  // (a linha de cima ocupa ~0,8 do tamanho acima da base, e a de baixo desce 0,7 por linha).
  ctx.font = font(100);
  // Largura real da linha: as letras avançam apertadas, mas a última aparece inteira.
  const lineWidth = (l: string) =>
    [...l].reduce((w, ch, i, all) => w + ctx.measureText(ch).width * (i === all.length - 1 ? 1 : squeeze), 0);
  const widest = Math.max(...lines.map((l) => lineWidth(l)));
  const size = Math.min(((W - margin * 2) / widest) * 100, (block - margin * 2) / 1.5);
  ctx.font = font(size);
  ctx.textBaseline = "alphabetic";
  ctx.globalAlpha = 0.17;
  const lineH = size * 0.7;
  // A linha de baixo apoia no pé do bloco vermelho; o "j" e o "g" de cima descem sobre ela.
  const firstBase = block - margin - lineH;
  lines.forEach((line, row) => {
    const advances = [...line].map((ch) => ctx.measureText(ch).width * squeeze);
    let x = W - margin - lineWidth(line); // encostada à direita, no espaço que o título deixa livre
    [...line].forEach((ch, i) => {
      ctx.fillStyle = tones[(i + row * 2) % tones.length];
      ctx.fillText(ch, x, firstBase + row * lineH);
      x += advances[i];
    });
  });
  ctx.restore();
}

/** Corta o texto com "…" para caber na largura. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

export async function renderRankingCard(game: string, subtitle: string, unit: string, entries: ShareEntry[], format: CardFormat = "story") {
  const L = LAYOUTS[format];
  const { W, H } = L;
  const rows = entries.slice(0, L.maxRows);
  const extra = entries.length > rows.length ? 1 : 0; // linha do "+ N jogadores"
  const room = L.listBottom - L.listTop;
  const gap = Math.max(L.minGap, Math.min(L.maxGap, room / (rows.length + extra * 0.6)));
  const k = gap / 140; // escala das linhas do ranking
  // Centraliza a lista no espaço que sobra entre o topo vermelho e o rodapé.
  const firstY = L.listTop + (room - gap * (rows.length + extra * 0.6)) / 2 + gap / 2;
  // Colunas acompanham a escala, para o avatar maior não encostar no número nem no nome.
  const avX = 200 + 50 * k;
  const nameX = avX + 52 * k + 24;
  await document.fonts?.load("700 40px Fredoka").catch(() => {});
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const font = (size: number, weight = 700, family = "Fredoka") => `${weight} ${Math.round(size)}px ${family}, Nunito, sans-serif`;

  // Fundo bege e bloco vermelho do topo
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.red;
  ctx.fillRect(0, 0, W, L.block);
  backdropWord(ctx, W, L.block, (n) => font(n));

  const titleMax = W - 144;

  ctx.fillStyle = C.cream;
  ctx.font = font(30, 800, "Nunito");
  ctx.letterSpacing = "8px";
  ctx.fillText("RANKING FINAL", 72, L.labelY);
  ctx.letterSpacing = "0px";
  ctx.font = font(L.titleSize);
  ctx.fillText(fit(ctx, game, titleMax), 72, L.titleY);
  ctx.globalAlpha = 0.8;
  ctx.font = font(32, 600, "Nunito");
  ctx.fillText(fit(ctx, subtitle, titleMax), 72, L.subY);
  ctx.globalAlpha = 1;

  // Ranking em lista, com o @ de cada um (quem preencheu) para marcar no story
  const imgs = await Promise.all(rows.map((e) => avatarImage(e.avatar)));
  rows.forEach((e, i) => {
    const y = firstY + i * gap;
    const first = e.place === 0;
    if (first) {
      ctx.beginPath();
      ctx.roundRect(48, y - 62 * k, W - 96, 124 * k, 32);
      ctx.fillStyle = C.cream;
      ctx.fill();
    }
    ctx.textAlign = "center";
    ctx.fillStyle = first ? C.red : C.muted;
    ctx.font = font((first ? 64 : 52) * k);
    ctx.fillText(`${e.place + 1}`, 125, y + 20 * k);
    circleImage(ctx, imgs[i], avX, y, (first ? 50 : 44) * k, first ? C.red : C.green);

    ctx.textAlign = "left";
    ctx.fillStyle = C.ink;
    ctx.font = font((first ? 50 : 44) * k);
    ctx.fillText(fit(ctx, e.name, W - 300 - nameX), nameX, e.handle ? y - 2 * k : y + 16 * k);
    if (e.handle) {
      ctx.fillStyle = first ? C.red : C.muted;
      ctx.font = font(28 * k, 800, "Nunito");
      ctx.fillText(fit(ctx, `@${e.handle}`, W - 300 - nameX), nameX, y + 38 * k);
    }

    ctx.textAlign = "right";
    ctx.fillStyle = first ? C.red : C.ink;
    ctx.font = font((first ? 52 : 44) * k);
    ctx.fillText(`${e.score}`, W - 72 - 52 * k, y + 16 * k);
    ctx.fillStyle = C.muted;
    ctx.font = font(26 * k, 700, "Nunito");
    ctx.fillText(unit, W - 72, y + 14 * k);

    if (!first && i < rows.length - 1) {
      ctx.fillStyle = "rgba(29,28,26,0.12)";
      ctx.fillRect(80, y + gap / 2, W - 160, 2);
    }
  });

  ctx.textAlign = "center";
  if (entries.length > L.maxRows) {
    ctx.fillStyle = C.muted;
    ctx.font = font(30, 700, "Nunito");
    const more = entries.length - L.maxRows;
    ctx.fillText(`+ ${more} ${more === 1 ? "jogador" : "jogadores"}`, W / 2, firstY + rows.length * gap - gap * 0.25);
  }

  // Rodapé
  ctx.fillStyle = C.ink;
  ctx.font = font(30, 700, "Nunito");
  ctx.fillText(`Jogue com a galera: ${location.host}`, W / 2, L.footY);

  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/png"));
}

/** O celular consegue abrir a tela de compartilhar com imagem? (No computador quase sempre não: baixa o arquivo.) */
export function canShareFiles() {
  try {
    const f = new File([new Blob()], "x.png", { type: "image/png" });
    return !!navigator.canShare?.({ files: [f] });
  } catch {
    return false;
  }
}

/**
 * Abre a tela de compartilhar do celular com a imagem; no computador, baixa o arquivo.
 * No story os @ já estão desenhados no card (o Instagram ignora o texto). No post (X), o texto vai
 * sem os @, que são do Instagram e podem não existir ou ser de outra pessoa lá.
 */
export async function shareRanking(game: string, subtitle: string, unit: string, entries: ShareEntry[], format: CardFormat = "story") {
  const blob = await renderRankingCard(game, subtitle, unit, entries, format);
  const file = new File([blob], `joguitos-${game.toLowerCase().replace(/\s+/g, "-")}-${format}.png`, { type: "image/png" });
  const tags = entries.flatMap((e) => (e.handle ? [`@${e.handle}`] : [])).join(" ");
  const text =
    format === "story" && tags
      ? `Ranking de ${game} no joguitos! ${tags} · ${location.origin}`
      : `Ranking de ${game} no joguitos! Jogue com a galera: ${location.origin}`;
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `Ranking · ${game}`, text });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "downloaded";
}
