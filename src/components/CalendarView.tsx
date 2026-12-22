import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  formatDateKey,
  getTodayKey,
  parseDateKey,
  type ProjectRecord,
  type TaskRecord,
} from "@/lib/tasky-types";
import {
  deleteGoogleCalendarEvent,
  listGoogleCalendarEvents,
  type GoogleCalendarEvent,
} from "@/lib/google-calendar";
import { useFirebase } from "./FirebaseProvider";
import { TaskRow } from "./TaskRow";

interface CalendarViewProps {
  tasks: TaskRecord[];
  projectsById: Map<string, ProjectRecord>;
  onToggleDone: (task: TaskRecord) => void;
  onEditTask: (task: TaskRecord) => void;
  onDeleteTask: (task: TaskRecord) => void;
  onCreateOnDate: (dateKey: string) => void;
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function getEventDateKey(event: GoogleCalendarEvent): string {
  if (event.start?.date) return event.start.date.slice(0, 10);
  if (event.start?.dateTime) {
    const dt = new Date(event.start.dateTime);
    if (!Number.isNaN(dt.getTime())) return formatDateKey(dt);
  }
  return "";
}

function getEventTimeLabel(event: GoogleCalendarEvent): string {
  if (event.start?.date) return "Dia inteiro";
  if (event.start?.dateTime) {
    const dt = new Date(event.start.dateTime);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(dt);
    }
  }
  return "";
}

export function CalendarView({
  tasks,
  projectsById,
  onToggleDone,
  onEditTask,
  onDeleteTask,
  onCreateOnDate,
}: CalendarViewProps) {
  const { calendarToken, connectGoogleCalendar, clearCalendarToken } = useFirebase();

  const todayKey = getTodayKey();
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(todayKey);

  const [gEvents, setGEvents] = useState<GoogleCalendarEvent[]>([]);
  const [gLoading, setGLoading] = useState(false);
  const [gError, setGError] = useState<string | null>(null);
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState<GoogleCalendarEvent | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);

  const loadGoogleEvents = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride ?? calendarToken;
      if (!token) return;
      setGLoading(true);
      setGError(null);
      try {
        const year = viewMonth.getFullYear();
        const month = viewMonth.getMonth();
        const timeMin = new Date(year, month - 1, 20, 0, 0, 0).toISOString();
        const timeMax = new Date(year, month + 1, 10, 23, 59, 59).toISOString();
        const items = await listGoogleCalendarEvents(token, timeMin, timeMax);
        setGEvents(items);
      } catch (err) {
        if (err instanceof Error && err.message === "CALENDAR_AUTH_EXPIRED") {
          clearCalendarToken();
          setGEvents([]);
          setGError("Sessão do Google Calendar expirou. Reconecte para atualizar os eventos.");
        } else {
          setGError(err instanceof Error ? err.message : "Erro ao carregar Google Calendar.");
        }
      } finally {
        setGLoading(false);
      }
    },
    [calendarToken, viewMonth, clearCalendarToken],
  );

  useEffect(() => {
    if (calendarToken) {
      void loadGoogleEvents(calendarToken);
    } else {
      setGEvents([]);
    }
  }, [calendarToken, viewMonth, loadGoogleEvents]);

  const handleConnect = async () => {
    const token = await connectGoogleCalendar();
    if (token) {
      await loadGoogleEvents(token);
    }
  };

  const handleConfirmDeleteEvent = async () => {
    if (!confirmDeleteEvent) return;
    setDeletingEventId(confirmDeleteEvent.id);
    try {
      let token = calendarToken;
      if (!token) {
        token = await connectGoogleCalendar();
      }
      if (!token) {
        setDeletingEventId(null);
        return;
      }
      await deleteGoogleCalendarEvent(token, confirmDeleteEvent.id);
      setGEvents((prev) => prev.filter((item) => item.id !== confirmDeleteEvent.id));
      toast.success("Evento removido do Google Calendar.");
      setConfirmDeleteEvent(null);
    } catch (err) {
      if (err instanceof Error && err.message === "CALENDAR_AUTH_EXPIRED") {
        clearCalendarToken();
        toast.error("Sessão do Google Calendar expirou. Reconecte e tente novamente.");
      } else {
        toast.error("Não foi possível remover o evento.");
      }
    } finally {
      setDeletingEventId(null);
    }
  };

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TaskRecord[]>();
    for (const task of tasks) {
      if (!task.dueDate) continue;
      const list = map.get(task.dueDate) ?? [];
      list.push(task);
      map.set(task.dueDate, list);
    }
    return map;
  }, [tasks]);

  const gEventsByDate = useMemo(() => {
    const map = new Map<string, GoogleCalendarEvent[]>();
    for (const event of gEvents) {
      const key = getEventDateKey(event);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(event);
      map.set(key, list);
    }
    return map;
  }, [gEvents]);

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ key: string; day: number; inMonth: boolean }> = [];

    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = firstWeekday - 1; i >= 0; i--) {
      const date = new Date(year, month - 1, prevMonthLastDay - i);
      cells.push({ key: formatDateKey(date), day: date.getDate(), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      cells.push({ key: formatDateKey(date), day: d, inMonth: true });
    }
    const remainder = cells.length % 7 === 0 ? 0 : 7 - (cells.length % 7);
    for (let d = 1; d <= remainder; d++) {
      const date = new Date(year, month + 1, d);
      cells.push({ key: formatDateKey(date), day: d, inMonth: false });
    }
    return cells;
  }, [viewMonth]);

  const monthLabel = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
  }).format(viewMonth);

  const selectedTasks = tasksByDate.get(selectedDate) ?? [];
  const selectedGEvents = gEventsByDate.get(selectedDate) ?? [];
  const selectedParsed = parseDateKey(selectedDate);
  const selectedHeading = selectedParsed
    ? new Intl.DateTimeFormat("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }).format(selectedParsed)
    : selectedDate;

  return (
    <div className="animate-ios-view space-y-5">
      {/* Google Calendar Sync Bar */}
      <div className="liquid-glass flex flex-col justify-between gap-3 rounded-2xl px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <CalendarCheck2
            className={`h-4 w-4 shrink-0 ${
              calendarToken ? "text-emerald-600 dark:text-emerald-400" : "text-primary"
            }`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground">
              {calendarToken ? "Google Calendar conectado" : "Google Calendar"}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {calendarToken
                ? `${gEvents.length} ${gEvents.length === 1 ? "evento carregado" : "eventos carregados"} neste período`
                : "Conecte para ver seus compromissos e criar lembretes nativos."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {calendarToken ? (
            <button
              type="button"
              disabled={gLoading}
              onClick={() => void loadGoogleEvents()}
              className="spring-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-60 whitespace-nowrap"
            >
              {gLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Atualizar agenda
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleConnect()}
              className="spring-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 whitespace-nowrap"
            >
              Conectar Google Calendar
            </button>
          )}
        </div>
      </div>

      {gError && (
        <p role="alert" className="text-xs font-medium text-destructive px-1">
          {gError}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Monthly Grid */}
        <section className="liquid-glass rounded-3xl p-4 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold capitalize text-foreground">
              {monthLabel}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
                }
                aria-label="Mês anterior"
                className="spring-press flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDate(todayKey);
                }}
                className="spring-press min-h-[40px] rounded-xl px-3 text-xs font-medium text-foreground hover:bg-accent"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() =>
                  setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
                }
                aria-label="Próximo mês"
                className="spring-press flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-2">
                {day}
              </div>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1">
            {calendarDays.map((cell) => {
              const list = tasksByDate.get(cell.key) ?? [];
              const evList = gEventsByDate.get(cell.key) ?? [];
              const totalItems = list.length + evList.length;
              const pendingCount = list.filter((t) => t.status !== "done").length;
              const isSelected = cell.key === selectedDate;
              const isToday = cell.key === todayKey;
              const hasOverdue = pendingCount > 0 && cell.key < todayKey;

              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => setSelectedDate(cell.key)}
                  className={`spring-press flex min-h-[50px] flex-col items-center justify-center rounded-2xl border text-sm transition-colors sm:min-h-[60px] ${
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : isToday
                        ? "border-primary/40 bg-primary/8 text-foreground"
                        : "border-transparent text-foreground hover:bg-accent/70"
                  } ${!cell.inMonth && !isSelected ? "opacity-40" : ""}`}
                >
                  <span className="font-mono text-xs font-medium tabular-nums">{cell.day}</span>
                  {totalItems > 0 && (
                    <span
                      className={`mt-1 font-mono text-[10px] leading-none tabular-nums ${
                        isSelected
                          ? "text-primary-foreground/90"
                          : hasOverdue
                            ? "font-semibold text-red-600 dark:text-red-400"
                            : "text-muted-foreground"
                      }`}
                    >
                      {totalItems} {totalItems === 1 ? "item" : "itens"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Selected Day Panel */}
        <section className="flex flex-col gap-3 lg:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold capitalize text-foreground">
                {selectedHeading}
              </h3>
              <p className="text-xs text-muted-foreground tabular-nums">
                {selectedTasks.length}{" "}
                {selectedTasks.length === 1 ? "tarefa" : "tarefas"}
                {selectedGEvents.length > 0 && (
                  <>
                    {" "}
                    · {selectedGEvents.length}{" "}
                    {selectedGEvents.length === 1 ? "evento Google" : "eventos Google"}
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onCreateOnDate(selectedDate)}
              className="spring-press inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Adicionar
            </button>
          </div>

          {selectedGEvents.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Google Calendar</p>
              {selectedGEvents.map((ev) => (
                <article
                  key={ev.id}
                  className="liquid-glass flex items-start justify-between gap-3 rounded-2xl px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {ev.summary || "Evento sem título"}
                    </p>
                    <p className="mt-0.5 text-xs text-emerald-700 tabular-nums dark:text-emerald-400">
                      {getEventTimeLabel(ev)} · Google Agenda
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {ev.htmlLink && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Abrir ${ev.summary ?? "evento"} no Google Calendar`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteEvent(ev)}
                      aria-label={`Remover ${ev.summary ?? "evento"} do Google Calendar`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {selectedTasks.length === 0 && selectedGEvents.length === 0 ? (
            <div className="liquid-glass rounded-3xl border-dashed p-8 text-center">
              <p className="text-sm font-medium text-foreground">Dia livre</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Nenhuma tarefa ou evento agendado para esta data.
              </p>
            </div>
          ) : selectedTasks.length > 0 ? (
            <div className="space-y-2">
              {selectedGEvents.length > 0 && (
                <p className="pt-1 text-xs font-medium text-muted-foreground">Tarefas Tasky</p>
              )}
              {selectedTasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  project={task.projectId ? projectsById.get(task.projectId) : undefined}
                  onToggleDone={onToggleDone}
                  onEdit={onEditTask}
                  onDelete={onDeleteTask}
                />
              ))}
            </div>
          ) : null}
        </section>
      </div>

      {/* Explicit Confirmation Dialog for Deleting a Google Calendar Event */}
      {confirmDeleteEvent && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingEventId) setConfirmDeleteEvent(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar remoção do evento"
        >
          <div className="liquid-glass animate-ios-sheet w-full rounded-t-3xl p-6 pb-safe sm:max-w-sm sm:rounded-3xl">
            <h3 className="font-display text-base font-semibold text-foreground">
              Remover evento do Google Calendar?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              O evento{" "}
              <strong className="text-foreground">
                {confirmDeleteEvent.summary || "sem título"}
              </strong>{" "}
              será excluído da sua agenda Google. Essa ação não pode ser desfeita.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(deletingEventId)}
                onClick={() => setConfirmDeleteEvent(null)}
                className="min-h-[40px] rounded-xl border border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-accent"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={Boolean(deletingEventId)}
                onClick={() => void handleConfirmDeleteEvent()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-destructive px-4 text-xs font-semibold text-destructive-foreground hover:opacity-90 disabled:opacity-60"
              >
                {deletingEventId && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                Confirmar exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
