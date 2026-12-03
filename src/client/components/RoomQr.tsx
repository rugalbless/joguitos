import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { encode } from "uqr";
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Portal no body: um pai com animação (transform) prenderia o `fixed` dentro dele.
  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-stage/60 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="QR Code da sala"
        className="flex w-full max-w-md animate-[fade-up_0.35s_ease-out_both] flex-col items-center gap-4 rounded-t-blob bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center shadow-cozy sm:rounded-blob"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-2xl font-bold">Aponte a câmera</h2>
        <QrCode text={url} className="aspect-square w-full max-w-80" />
        <div>
          <p className="text-sm font-bold uppercase tracking-widest text-muted">ou digite o código</p>
          <p className="font-display text-5xl font-bold tracking-[0.2em]">{code}</p>
        </div>
        <Button size="lg" variant="soft" className="w-full" onClick={onClose}>
          Fechar
        </Button>
      </div>
    </div>,
    document.body,
  );
}
