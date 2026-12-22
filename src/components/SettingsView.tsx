import { useEffect, useState } from "react";
import { Loader2, LogOut, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  BLUEPRINT_LIMITS,
  PRIORITY_LABELS,
  type DefaultLandingView,
  type TaskPriority,
  type ThemePreference,
  type UserProfile,
} from "@/lib/tasky-types";
import { seedSampleWorkspace, updateUserPreferences } from "@/lib/tasky-data";
import { useFirebase } from "./FirebaseProvider";

interface SettingsViewProps {
  profile: UserProfile | null;
}

export function SettingsView({ profile }: SettingsViewProps) {
  const { user, theme, setThemeLocal, signOutUser } = useFirebase();
  const [displayName, setDisplayName] = useState(profile?.displayName ?? user?.displayName ?? "");
  const [defaultPriority, setDefaultPriority] = useState<TaskPriority>(
    profile?.defaultPriority ?? "medium",
  );
  const [defaultView, setDefaultView] = useState<DefaultLandingView>(
    profile?.defaultView ?? "today",
  );
  const [selectedTheme, setSelectedTheme] = useState<ThemePreference>(profile?.theme ?? theme);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setDefaultPriority(profile.defaultPriority);
    setDefaultView(profile.defaultView);
    setSelectedTheme(profile.theme);
  }, [profile]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = displayName.trim();
    if (!clean) {
      toast.error("Informe um nome de exibição.");
      return;
    }
    setSaving(true);
    try {
      setThemeLocal(selectedTheme);
      await updateUserPreferences({
        displayName: clean,
        theme: selectedTheme,
        defaultPriority,
        defaultView,
      });
      toast.success("Preferências salvas.");
    } catch {
      toast.error("Não foi possível salvar suas preferências.");
    } finally {
      setSaving(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedSampleWorkspace();
      toast.success("Projetos e tarefas de exemplo adicionados.");
    } catch {
      toast.error("Não foi possível carregar os exemplos.");
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6"
      >
        <div>
          <h2 className="font-display text-base font-semibold text-foreground">
            Perfil e preferências
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            As alterações ficam sincronizadas entre mobile e desktop.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="pref-name" className="mb-1.5 block text-xs font-medium text-muted-foreground">
              Nome de exibição
            </label>
            <input
              id="pref-name"
              type="text"
              value={displayName}
              maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
              onChange={(e) => setDisplayName(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">E-mail</span>
            <p className="min-h-[44px] rounded-lg border border-border bg-muted/50 px-3.5 py-2.5 text-sm text-muted-foreground">
              {profile?.email ?? user?.email ?? ""}
            </p>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Tema</span>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
              {(
                [
                  { id: "light", label: "Claro" },
                  { id: "dark", label: "Escuro" },
                  { id: "system", label: "Sistema" },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    setSelectedTheme(option.id);
                    setThemeLocal(option.id);
                  }}
                  className={`min-h-[40px] rounded-md text-xs font-medium transition-colors ${
                    selectedTheme === option.id
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pref-priority" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Prioridade padrão
              </label>
              <select
                id="pref-priority"
                value={defaultPriority}
                onChange={(e) => setDefaultPriority(e.target.value as TaskPriority)}
                className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="low">{PRIORITY_LABELS.low}</option>
                <option value="medium">{PRIORITY_LABELS.medium}</option>
                <option value="high">{PRIORITY_LABELS.high}</option>
              </select>
            </div>

            <div>
              <label htmlFor="pref-view" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Tela inicial
              </label>
              <select
                id="pref-view"
                value={defaultView}
                onChange={(e) => setDefaultView(e.target.value as DefaultLandingView)}
                className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="today">Hoje</option>
                <option value="all">Todas / Inbox</option>
                <option value="board">Quadro Kanban</option>
                <option value="calendar">Calendário</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-border pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Salvar preferências
          </button>
        </div>
      </form>

      {profile && !profile.demoSeeded && (
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-display text-sm font-semibold text-foreground">
              Começar com exemplos
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Adicione 2 projetos e 6 tarefas demonstrativas para explorar o aplicativo.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeed()}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {seeding ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            )}
            Carregar exemplos
          </button>
        </section>
      )}

      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center">
        <div>
          <h3 className="font-display text-sm font-semibold text-foreground">Sessão</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Encerre sua sessão neste dispositivo com segurança.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void signOutUser()}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-destructive/30 px-4 text-xs font-medium text-destructive hover:bg-destructive/10 whitespace-nowrap shrink-0"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sair da conta
        </button>
      </section>
    </div>
  );
}
