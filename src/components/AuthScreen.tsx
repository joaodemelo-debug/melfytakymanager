import { useState } from "react";
import { AlarmClock, BarChart3, Calendar, CheckSquare, Loader2, MessageCircle, Moon, Sun } from "lucide-react";
import workspaceHero from "@/assets/images/tasky_workspace_hero_1797953233741.jpg";
import { useFirebase } from "./FirebaseProvider";

export function AuthScreen() {
  const { signInWithGoogle, signingIn, resolvedTheme, setThemeLocal } = useFirebase();
  const [imageError, setImageError] = useState(false);

  const toggleTheme = () => {
    setThemeLocal(resolvedTheme === "dark" ? "light" : "dark");
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Compact Top Bar matching 3-zone contract */}
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-5 sm:px-8">
        <span className="font-display text-lg font-bold tracking-tight text-foreground whitespace-nowrap shrink-0">
          Tasky Manager
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-accent"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main Split Layout: Desktop 2-column, Mobile stacked */}
      <main className="mx-auto grid max-w-6xl grid-cols-1 items-stretch gap-10 px-5 pb-16 pt-6 sm:px-8 lg:min-h-[calc(100vh-5rem)] lg:grid-cols-12 lg:items-center lg:gap-12 lg:pt-2">
        <section className="flex flex-col justify-center lg:col-span-5">
          <p className="text-sm font-medium text-primary">Mobile e desktop sincronizados</p>
          <h1 className="mt-3 font-display text-3xl font-bold leading-[1.12] tracking-tight text-foreground sm:text-4xl lg:text-[2.75rem]">
            Clareza total para as suas tarefas diárias
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted-foreground">
            Organize prioridades, prazos, subtarefas e projetos em um único espaço pensado para o
            toque no celular e para o fluxo rápido no computador.
          </p>

          <div className="mt-8">
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={signingIn}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {signingIn ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.27-.96 2.34-2.04 3.06v2.54h3.3c1.93-1.78 3.05-4.4 3.05-7.5 0-.62-.06-1.22-.16-1.83z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 21c2.75 0 5.06-.91 6.75-2.47l-3.3-2.54c-.91.61-2.08.97-3.45.97-2.65 0-4.9-1.79-5.7-4.2H3.06v2.62C4.74 18.72 8.19 21 12.17 21z"
                  />
                  <path
                    fill="currentColor"
                    d="M6.47 12.76c-.2-.61-.32-1.26-.32-1.93s.12-1.32.32-1.93V6.28H3.06A8.98 8.98 0 0 0 2 10.83c0 1.45.35 2.82 1.06 4.05l3.41-2.12z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 4.7c1.5 0 2.84.52 3.9 1.52l2.92-2.92C17.22 1.66 14.92.67 12.17.67 8.19.67 4.74 2.95 3.06 6.28l3.41 2.62c.8-2.41 3.05-4.2 5.7-4.2z"
                  />
                </svg>
              )}
              <span>{signingIn ? "Conectando..." : "Entrar com Google"}</span>
            </button>
            <p className="mt-3 text-xs text-muted-foreground">
              Seus dados ficam protegidos e acessíveis apenas pela sua conta.
            </p>
          </div>

          <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-border pt-7">
            <div className="flex items-start gap-2.5">
              <BarChart3 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <dt className="text-sm font-medium text-foreground">Análises e IA</dt>
                <dd className="text-xs text-muted-foreground">Insights e priorização</dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <dt className="text-sm font-medium text-foreground">Google Calendar</dt>
                <dd className="text-xs text-muted-foreground">Agenda sincronizada</dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <AlarmClock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <dt className="text-sm font-medium text-foreground">Alarmes e Ilha</dt>
                <dd className="text-xs text-muted-foreground">Alertas e arquivo .ics</dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <dt className="text-sm font-medium text-foreground">WhatsApp</dt>
                <dd className="text-xs text-muted-foreground">Relatório semanal</dd>
              </div>
            </div>
          </dl>
        </section>

        <section className="lg:col-span-7">
          <div className="liquid-glass overflow-hidden rounded-3xl">
            {!imageError ? (
              <img
                src={workspaceHero}
                alt="Mesa organizada com caderno aberto, caneta azul e notebook representando produtividade calma no Tasky Manager"
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="aspect-[4/3] w-full object-cover"
              />
            ) : (
              <div className="flex aspect-[4/3] w-full flex-col items-center justify-center bg-gradient-to-br from-primary/10 via-muted to-background p-8 text-center">
                <CheckSquare className="h-12 w-12 text-primary/70" aria-hidden="true" />
                <p className="mt-3 font-display text-lg font-semibold text-foreground">
                  Tasky Manager
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Organize seu dia com simplicidade.
                </p>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
