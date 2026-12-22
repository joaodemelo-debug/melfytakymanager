import { useState } from "react";
import { Download, Share, X } from "lucide-react";
import { usePWAInstall } from "@/lib/alarm-engine";

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="spring-press inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Instalar app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="spring-press inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-accent whitespace-nowrap shrink-0"
        >
          <Share className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          Instalar no iPhone
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Instalar no iPhone"
          >
            <div className="liquid-glass animate-ios-sheet w-full rounded-t-3xl p-6 pb-safe sm:max-w-sm sm:rounded-3xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-foreground">
                  Instalar no iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fechar"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm text-foreground">
                <li>
                  1. Toque em <strong>Compartilhar</strong> na barra do Safari.
                </li>
                <li>
                  2. Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
                </li>
                <li>
                  3. Confirme em <strong>Adicionar</strong> para usar em tela cheia como app nativo.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="spring-press mt-6 min-h-[44px] w-full rounded-xl bg-primary text-sm font-semibold text-primary-foreground"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
