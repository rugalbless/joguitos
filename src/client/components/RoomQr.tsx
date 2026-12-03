import { useMemo } from "react";
import { encode } from "uqr";
import { Sheet } from "./Sheet";
import { Button } from "./ui";

/** Desenha o QR em SVG: um único path com um quadradinho por módulo preto. */
export function QrCode({ text, className }: { text: string; className?: string }) {
  const { path, size } = useMemo(() => {
    const qr = encode(text, { ecc: "M", border: 2 });
    let d = "";
    qr.data.forEach((row, y) =>
      row.forEach((on, x) => {
        if (on) d += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return { path: d, size: qr.size };
  }, [text]);

  return (
    // Sempre escuro sobre claro (stage/stage-ink não mudam no tema escuro): QR invertido nem toda câmera lê.
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className={`rounded-2xl bg-stage-ink ${className ?? ""}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR Code da sala"
    >
      <path d={path} className="fill-stage" />
    </svg>
  );
}

/** Tela grande com o QR para a galera escanear o celular do anfitrião. */
export function RoomQrSheet({ code, url, onClose }: { code: string; url: string; onClose: () => void }) {
  return (
    <Sheet label="QR Code da sala" onClose={onClose}>
      <h2 className="text-2xl font-bold">Aponte a câmera</h2>
      <QrCode text={url} className="aspect-square w-full max-w-80" />
      <div>
        <p className="text-sm font-bold uppercase tracking-widest text-muted">ou digite o código</p>
        <p className="font-display text-5xl font-bold tracking-[0.2em]">{code}</p>
      </div>
      <Button size="lg" variant="soft" className="w-full" onClick={onClose}>
        Fechar
      </Button>
    </Sheet>
  );
}
