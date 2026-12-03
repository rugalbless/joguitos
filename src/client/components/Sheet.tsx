import { type ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";

/** Janela que sobe de baixo no celular (centralizada em telas maiores). Fecha tocando fora ou com Esc. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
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
        aria-label={label}
        className="flex w-full max-w-md animate-[fade-up_0.35s_ease-out_both] flex-col items-center gap-4 rounded-t-blob bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center shadow-cozy sm:rounded-blob"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
