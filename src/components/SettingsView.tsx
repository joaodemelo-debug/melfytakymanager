import { useEffect, useState } from "react";
import { Bell, Loader2, LogOut, MessageCircle, Sparkles, Volume2 } from "lucide-react";
import { toast } from "sonner";
import {
  ALARM_SOUND_LABELS,
  BLUEPRINT_LIMITS,
  PRIORITY_LABELS,
  type AlarmSound,
  type DefaultLandingView,
  type TaskPriority,
  type ThemePreference,
  type UserProfile,
} from "@/lib/tasky-types";
import { seedSampleWorkspace, updateUserPreferences } from "@/lib/tasky-data";
import { playAlarmSound, requestNotificationPermission } from "@/lib/alarm-engine";
import { useFirebase } from "./FirebaseProvider";
import { PWAInstallButton } from "./PWAInstallButton";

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
  const [whatsappPhone, setWhatsappPhone] = useState(profile?.whatsappPhone ?? "");
  const [alarmSound, setAlarmSound] = useState<AlarmSound>(profile?.alarmSound ?? "chime");
  const [remindersEnabled, setRemindersEnabled] = useState(profile?.remindersEnabled ?? true);
  const [selectedTheme, setSelectedTheme] = useState<ThemePreference>(profile?.theme ?? theme);
  const [notifPerm, setNotifPerm] = useState<string>(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
    return Notification.permission;
  });
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setDefaultPriority(profile.defaultPriority);
    setDefaultView(profile.defaultView);
    setWhatsappPhone(profile.whatsappPhone ?? "");
    setAlarmSound(profile.alarmSound ?? "chime");
    setRemindersEnabled(profile.remindersEnabled ?? true);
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
        whatsappPhone,
        alarmSound,
        remindersEnabled,
      });
      toast.success("Preferências salvas.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar suas preferências.");
    } finally {
      setSaving(false);
    }
  };

  const handleEnableNotifications = async () => {
    const result = await requestNotificationPermission();
    setNotifPerm(result);
    if (result === "granted") {
      toast.success("Notificações push ativadas!");
    } else if (result === "denied") {
      toast.error("Permissão bloqueada. Libere nas configurações do navegador.");
    } else if (result === "unsupported") {
      toast.error("Este navegador não suporta notificações push.");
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

  const notifStatusLabel =
    notifPerm === "granted"
      ? "Concedida"
      : notifPerm === "denied"
        ? "Bloqueada"
        : notifPerm === "unsupported"
          ? "Não suportada"
          : "Não configurada";

  return (
    <div className="animate-ios-view max-w-2xl space-y-6">
      <form
        onSubmit={handleSave}
        className="liquid-glass space-y-5 rounded-3xl p-5 sm:p-6"
      >
        <div>
          <h2 className="font-display text-base font-semibold text-foreground">
            Perfil e preferências
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            As alterações ficam sincronizadas em tempo real entre mobile e desktop.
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
              className="min-h-[44px] w-full rounded-xl border border-input bg-background/80 px-3.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">E-mail</span>
            <p className="min-h-[44px] rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-sm text-muted-foreground">
              {profile?.email ?? user?.email ?? ""}
            </p>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Tema</span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted/80 p-1">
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
                  className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors ${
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
                className="min-h-[44px] w-full rounded-xl border border-input bg-background/80 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                className="min-h-[44px] w-full rounded-xl border border-input bg-background/80 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="today">Hoje</option>
                <option value="all">Todas / Inbox</option>
                <option value="board">Quadro Kanban</option>
                <option value="calendar">Calendário</option>
                <option value="analytics">Análises e IA</option>
              </select>
            </div>
          </div>

          {/* WhatsApp weekly report destination */}
          <div className="border-t border-border/80 pt-4">
            <label
              htmlFor="pref-whatsapp"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-foreground"
            >
              <MessageCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              Relatório semanal no WhatsApp
            </label>
            <input
              id="pref-whatsapp"
              type="tel"
              value={whatsappPhone}
              maxLength={BLUEPRINT_LIMITS.WHATSAPP_MAX}
              onChange={(e) => setWhatsappPhone(e.target.value)}
              placeholder="+55 11 99999-9999 ou +258 84 000 0000"
              className="min-h-[44px] w-full rounded-xl border border-input bg-background/80 px-3.5 text-sm text-foreground tabular-nums placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
              Permite enviar o resumo semanal em 1 toque pelo WhatsApp na aba Análises. Envios
              automáticos em segundo plano exigem uma integração externa com a WhatsApp Business API.
            </p>
          </div>

          {/* Push Notifications & Alarm preferences */}
          <div className="space-y-3 border-t border-border/80 pt-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Bell className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  Notificações e alarme
                </h3>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Ative alertas sonoros para tarefas com data e horário definidos.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={remindersEnabled}
                onClick={() => setRemindersEnabled((prev) => !prev)}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  remindersEnabled ? "bg-primary" : "bg-muted-foreground/30"
                }`}
              >
                <span
                  className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    remindersEnabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pref-sound" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Toque do alarme
                </label>
                <div className="flex gap-2">
                  <select
                    id="pref-sound"
                    value={alarmSound}
                    onChange={(e) => setAlarmSound(e.target.value as AlarmSound)}
                    className="min-h-[42px] flex-1 rounded-xl border border-input bg-background/80 px-3 text-sm text-foreground"
                  >
                    {(Object.keys(ALARM_SOUND_LABELS) as AlarmSound[]).map((key) => (
                      <option key={key} value={key}>
                        {ALARM_SOUND_LABELS[key]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => playAlarmSound(alarmSound, false)}
                    aria-label="Testar som do alarme"
                    className="spring-press inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-accent whitespace-nowrap"
                  >
                    <Volume2 className="h-4 w-4 text-primary" aria-hidden="true" />
                    Testar
                  </button>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Permissão push ({notifStatusLabel})
                </span>
                <button
                  type="button"
                  onClick={() => void handleEnableNotifications()}
                  disabled={notifPerm === "granted" || notifPerm === "unsupported"}
                  className="spring-press min-h-[42px] w-full rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-accent disabled:opacity-60"
                >
                  {notifPerm === "granted"
                    ? "Notificações ativadas"
                    : "Ativar notificações push"}
                </button>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Como aplicativo web, o alarme sonoro toca na Ilha Dinâmica enquanto o app está aberto.
              Para alertas nativos no iPhone ou Android mesmo com a tela fechada, envie a tarefa ao
              Google Calendar ou baixe o arquivo <strong>.ics</strong> no editor da tarefa.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/80 pt-4">
          <PWAInstallButton />
          <button
            type="submit"
            disabled={saving}
            className="spring-press inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60 ml-auto"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Salvar preferências
          </button>
        </div>
      </form>

      {profile && !profile.demoSeeded && (
        <section className="liquid-glass flex flex-col justify-between gap-4 rounded-3xl p-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-display text-sm font-semibold text-foreground">
              Começar com exemplos
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Adicione 2 projetos e 6 tarefas demonstrativas com categorias e alarmes.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeed()}
            className="spring-press inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-60 whitespace-nowrap shrink-0"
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

      <section className="liquid-glass flex flex-col justify-between gap-4 rounded-3xl p-5 sm:flex-row sm:items-center">
        <div>
          <h3 className="font-display text-sm font-semibold text-foreground">Sessão</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Encerre sua sessão neste dispositivo com segurança.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void signOutUser()}
          className="spring-press inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-destructive/30 px-4 text-xs font-medium text-destructive hover:bg-destructive/10 whitespace-nowrap shrink-0"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sair da conta
        </button>
      </section>
    </div>
  );
}
