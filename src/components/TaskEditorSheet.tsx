import { useEffect, useState } from "react";
import {
  AlarmClock,
  CalendarCheck2,
  CalendarPlus,
  CalendarX2,
  Check,
  Download,
  Loader2,
  Plus,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  ALLOWED_ALARM_OFFSETS,
  BLUEPRINT_LIMITS,
  CATEGORY_KEYS,
  CATEGORY_META,
  createSafeId,
  getTodayKey,
  normalizeAlarmOffset,
  normalizeCategory,
  PRIORITY_LABELS,
  sanitizeSubtasks,
  sanitizeTags,
  STATUS_LABELS,
  type AlarmSound,
  type ProjectRecord,
  type SubtaskItem,
  type TaskCategory,
  type TaskPriority,
  type TaskRecord,
  type TaskStatus,
} from "@/lib/tasky-types";
import { updateTaskCalendarEventId, type TaskInput } from "@/lib/tasky-data";
import {
  createGoogleCalendarEventForTask,
  deleteGoogleCalendarEvent,
  downloadTaskAlarmICS,
} from "@/lib/google-calendar";
import { playAlarmSound } from "@/lib/alarm-engine";
import { useFirebase } from "./FirebaseProvider";

interface TaskEditorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTask: TaskRecord | null;
  projects: ProjectRecord[];
  defaultPriority: TaskPriority;
  defaultDate?: string;
  defaultProjectId?: string;
  defaultStatus?: TaskStatus;
  alarmSound?: AlarmSound;
  onSave: (input: TaskInput, editingTaskId: string | null) => Promise<void>;
  onDelete?: (taskId: string) => Promise<void>;
}

export function TaskEditorSheet({
  open,
  onOpenChange,
  editingTask,
  projects,
  defaultPriority,
  defaultDate = "",
  defaultProjectId = "",
  defaultStatus = "todo",
  alarmSound = "chime",
  onSave,
  onDelete,
}: TaskEditorSheetProps) {
  const { calendarToken, connectGoogleCalendar, clearCalendarToken } = useFirebase();

  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [priority, setPriority] = useState<TaskPriority>(defaultPriority);
  const [category, setCategory] = useState<TaskCategory>("pessoal");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [alarmEnabled, setAlarmEnabled] = useState(false);
  const [alarmMinutesBefore, setAlarmMinutesBefore] = useState<number>(0);
  const [calendarEventId, setCalendarEventId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [confirmUnlinkCal, setConfirmUnlinkCal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setConfirmUnlinkCal(false);
    setFormError("");
    setNewSubtaskTitle("");
    if (editingTask) {
      setTitle(editingTask.title);
      setNotes(editingTask.notes);
      setStatus(editingTask.status);
      setPriority(editingTask.priority);
      setCategory(normalizeCategory(editingTask.category));
      setDueDate(editingTask.dueDate);
      setDueTime(editingTask.dueTime);
      setAlarmEnabled(Boolean(editingTask.alarmEnabled && editingTask.dueDate && editingTask.dueTime));
      setAlarmMinutesBefore(normalizeAlarmOffset(editingTask.alarmMinutesBefore));
      setCalendarEventId(editingTask.calendarEventId ?? "");
      setProjectId(editingTask.projectId);
      setTagsText(editingTask.tags.join(", "));
      setSubtasks(editingTask.subtasks);
    } else {
      setTitle("");
      setNotes("");
      setStatus(defaultStatus);
      setPriority(defaultPriority);
      setCategory("pessoal");
      setDueDate(defaultDate);
      setDueTime("");
      setAlarmEnabled(false);
      setAlarmMinutesBefore(10);
      setCalendarEventId("");
      setProjectId(defaultProjectId);
      setTagsText("");
      setSubtasks([]);
    }
  }, [open, editingTask, defaultPriority, defaultDate, defaultProjectId, defaultStatus]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  if (!open) return null;

  const handleAddSubtask = () => {
    const clean = newSubtaskTitle.trim().slice(0, BLUEPRINT_LIMITS.SUBTASK_TITLE_MAX);
    if (!clean) return;
    if (subtasks.length >= BLUEPRINT_LIMITS.SUBTASKS_COUNT_MAX) {
      setFormError(`Limite máximo de ${BLUEPRINT_LIMITS.SUBTASKS_COUNT_MAX} subtarefas.`);
      return;
    }
    setSubtasks((prev) => [...prev, { id: createSafeId("sub"), title: clean, done: false }]);
    setNewSubtaskTitle("");
    setFormError("");
  };

  const toggleSubtask = (id: string) => {
    setSubtasks((prev) =>
      prev.map((item) => (item.id === id ? { ...item, done: !item.done } : item)),
    );
  };

  const removeSubtask = (id: string) => {
    setSubtasks((prev) => prev.filter((item) => item.id !== id));
  };

  const buildDraftTaskRecord = (): TaskRecord => ({
    id: editingTask?.id ?? createSafeId("draft"),
    ownerId: editingTask?.ownerId ?? "",
    title: title.trim() || "Tarefa Tasky",
    notes: notes.trim(),
    status,
    priority,
    category,
    dueDate,
    dueTime: dueDate ? dueTime : "",
    alarmEnabled: Boolean(alarmEnabled && dueDate && dueTime),
    alarmMinutesBefore: normalizeAlarmOffset(alarmMinutesBefore),
    calendarEventId,
    projectId,
    tags: sanitizeTags(tagsText.split(",")),
    subtasks: sanitizeSubtasks(subtasks),
  });

  const handleSendToCalendar = async () => {
    if (!dueDate) {
      setFormError("Defina uma data de prazo antes de enviar para o Google Calendar.");
      return;
    }
    if (!title.trim()) {
      setFormError("Escreva um título antes de enviar para o Google Calendar.");
      return;
    }
    setCalendarBusy(true);
    setFormError("");
    try {
      let token = calendarToken;
      if (!token) {
        token = await connectGoogleCalendar();
      }
      if (!token) {
        setCalendarBusy(false);
        return;
      }

      const draft = buildDraftTaskRecord();
      let event;
      try {
        event = await createGoogleCalendarEventForTask(token, draft);
      } catch (err) {
        if (err instanceof Error && err.message === "CALENDAR_AUTH_EXPIRED") {
          clearCalendarToken();
          const refreshed = await connectGoogleCalendar();
          if (!refreshed) {
            setCalendarBusy(false);
            return;
          }
          event = await createGoogleCalendarEventForTask(refreshed, draft);
        } else {
          throw err;
        }
      }

      setCalendarEventId(event.id);
      if (editingTask) {
        await updateTaskCalendarEventId(editingTask.id, event.id);
      }
      toast.success("Evento criado no Google Calendar com lembrete!");
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Erro ao sincronizar com Google Calendar.",
      );
    } finally {
      setCalendarBusy(false);
    }
  };

  const handleRemoveFromCalendar = async () => {
    if (!calendarEventId) return;
    setCalendarBusy(true);
    setFormError("");
    try {
      let token = calendarToken;
      if (!token) {
        token = await connectGoogleCalendar();
      }
      if (!token) {
        setCalendarBusy(false);
        return;
      }

      try {
        await deleteGoogleCalendarEvent(token, calendarEventId);
      } catch (err) {
        if (err instanceof Error && err.message === "CALENDAR_AUTH_EXPIRED") {
          clearCalendarToken();
          const refreshed = await connectGoogleCalendar();
          if (!refreshed) {
            setCalendarBusy(false);
            return;
          }
          await deleteGoogleCalendarEvent(refreshed, calendarEventId);
        } else {
          throw err;
        }
      }

      setCalendarEventId("");
      setConfirmUnlinkCal(false);
      if (editingTask) {
        await updateTaskCalendarEventId(editingTask.id, "");
      }
      toast.success("Evento removido do Google Calendar.");
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Não foi possível remover do Google Calendar.",
      );
    } finally {
      setCalendarBusy(false);
    }
  };

  const handleDownloadICS = () => {
    if (!dueDate) {
      setFormError("Defina uma data de prazo para baixar o alarme (.ics).");
      return;
    }
    downloadTaskAlarmICS(buildDraftTaskRecord());
    toast.success("Arquivo .ics gerado! Abra no celular para ativar o alarme nativo.");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError("Escreva um título para a tarefa.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const parsedTags = sanitizeTags(tagsText.split(","));
      const cleanedSubtasks = sanitizeSubtasks(subtasks);
      await onSave(
        {
          title: cleanTitle.slice(0, BLUEPRINT_LIMITS.TASK_TITLE_MAX),
          notes: notes.trim().slice(0, BLUEPRINT_LIMITS.TASK_NOTES_MAX),
          status,
          priority,
          category,
          dueDate,
          dueTime: dueDate ? dueTime : "",
          alarmEnabled: Boolean(alarmEnabled && dueDate && dueTime),
          alarmMinutesBefore: normalizeAlarmOffset(alarmMinutesBefore),
          calendarEventId,
          projectId,
          tags: parsedTags,
          subtasks: cleanedSubtasks,
        },
        editingTask?.id ?? null,
      );
      onOpenChange(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Não foi possível salvar a tarefa.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTask || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(editingTask.id);
      onOpenChange(false);
    } catch {
      setFormError("Não foi possível excluir a tarefa.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[3px] md:items-center md:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onOpenChange(false);
      }}
      role="dialog"
      aria-modal="true"
      aria-label={editingTask ? "Editar tarefa" : "Nova tarefa"}
    >
      <div className="liquid-glass animate-ios-sheet flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl text-card-foreground shadow-2xl md:max-h-[88vh] md:max-w-xl md:rounded-3xl">
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-3 md:hidden" aria-hidden="true">
          <div className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-border/80 px-5 py-3.5">
          <h2 className="font-display text-base font-semibold text-foreground">
            {editingTask ? "Editar tarefa" : "Nova tarefa"}
          </h2>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Fechar"
            className="spring-press flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable form body */}
        <form id="task-editor-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5">
          <div className="space-y-4">
            <div>
              <label htmlFor="task-title" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Título
              </label>
              <input
                id="task-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.TASK_TITLE_MAX}
                placeholder="Ex.: Enviar relatório semanal"
                autoFocus
                className="min-h-[44px] w-full rounded-xl border border-input bg-background/80 px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div>
              <label htmlFor="task-notes" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Notas
              </label>
              <textarea
                id="task-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.TASK_NOTES_MAX}
                placeholder="Detalhes, links ou observações úteis..."
                className="w-full resize-none rounded-xl border border-input bg-background/80 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            {/* Status & Priority segmented rows */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Status</span>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted/80 p-1">
                  {(["todo", "in_progress", "done"] as TaskStatus[]).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setStatus(option)}
                      className={`min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        status === option
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {option === "in_progress" ? "Progresso" : STATUS_LABELS[option]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Prioridade
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted/80 p-1">
                  {(["low", "medium", "high"] as TaskPriority[]).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setPriority(option)}
                      className={`min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        priority === option
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {PRIORITY_LABELS[option]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Category & Project */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="task-category" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Categoria
                </label>
                <select
                  id="task-category"
                  value={category}
                  onChange={(e) => setCategory(normalizeCategory(e.target.value))}
                  className="min-h-[44px] w-full rounded-xl border border-input bg-background/80 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {CATEGORY_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {CATEGORY_META[key].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="task-project" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Projeto
                </label>
                <select
                  id="task-project"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-input bg-background/80 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Sem projeto (Inbox)</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Date & Time */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="task-due-date" className="text-xs font-medium text-muted-foreground">
                    Prazo
                  </label>
                  <button
                    type="button"
                    onClick={() => setDueDate(getTodayKey())}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Hoje
                  </button>
                </div>
                <input
                  id="task-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                    setDueDate(e.target.value);
                    if (!e.target.value) setAlarmEnabled(false);
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-input bg-background/80 px-3 text-sm text-foreground tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <div>
                <label htmlFor="task-due-time" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Horário (opcional)
                </label>
                <input
                  id="task-due-time"
                  type="time"
                  value={dueTime}
                  disabled={!dueDate}
                  onChange={(e) => {
                    setDueTime(e.target.value);
                    if (!e.target.value) setAlarmEnabled(false);
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-input bg-background/80 px-3 text-sm text-foreground tabular-nums disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </div>

            {/* Alarm & Native Calendar Alerts */}
            <div className="space-y-3 rounded-2xl border border-border/80 bg-background/55 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlarmClock className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-semibold text-foreground">Alarme e lembrete</p>
                    <p className="text-[11px] text-muted-foreground">
                      {dueDate && dueTime
                        ? "Toca na Ilha Dinâmica com o app aberto."
                        : "Defina data e horário para ativar o alarme."}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={alarmEnabled}
                  disabled={!dueDate || !dueTime}
                  onClick={() => setAlarmEnabled((prev) => !prev)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40 ${
                    alarmEnabled ? "bg-primary" : "bg-muted-foreground/30"
                  }`}
                >
                  <span
                    className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                      alarmEnabled ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {alarmEnabled && dueDate && dueTime && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label htmlFor="task-alarm-offset" className="text-xs text-muted-foreground">
                    Disparar:
                  </label>
                  <select
                    id="task-alarm-offset"
                    value={alarmMinutesBefore}
                    onChange={(e) => setAlarmMinutesBefore(normalizeAlarmOffset(Number(e.target.value)))}
                    className="min-h-[36px] rounded-lg border border-input bg-card px-2.5 text-xs text-foreground"
                  >
                    {ALLOWED_ALARM_OFFSETS.map((min) => (
                      <option key={min} value={min}>
                        {min === 0 ? "No horário exato" : `${min} min antes`}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => playAlarmSound(alarmSound, false)}
                    className="spring-press inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Testar som
                  </button>
                </div>
              )}

              {dueDate && (
                <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                  {calendarEventId ? (
                    confirmUnlinkCal ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-medium text-foreground">
                          Remover este evento da sua agenda Google?
                        </span>
                        <button
                          type="button"
                          disabled={calendarBusy}
                          onClick={() => void handleRemoveFromCalendar()}
                          className="min-h-[34px] rounded-lg bg-destructive px-2.5 text-xs font-medium text-destructive-foreground"
                        >
                          {calendarBusy ? "Removendo..." : "Confirmar"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmUnlinkCal(false)}
                          className="min-h-[34px] rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                          No Google Calendar
                        </span>
                        <button
                          type="button"
                          onClick={() => setConfirmUnlinkCal(true)}
                          className="spring-press inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground hover:text-destructive"
                        >
                          <CalendarX2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Remover
                        </button>
                      </>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={calendarBusy}
                      onClick={() => void handleSendToCalendar()}
                      className="spring-press inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/15 disabled:opacity-60"
                    >
                      {calendarBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Enviar para Google Calendar
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleDownloadICS}
                    className="spring-press inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Baixar alarme (.ics)
                  </button>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="task-tags" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Etiquetas (separadas por vírgula)
              </label>
              <input
                id="task-tags"
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="cliente, urgente"
                className="min-h-[44px] w-full rounded-xl border border-input bg-background/80 px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            {/* Subtasks checklist */}
            <div className="border-t border-border/80 pt-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Subtarefas ({subtasks.length}/{BLUEPRINT_LIMITS.SUBTASKS_COUNT_MAX})
                </span>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.SUBTASK_TITLE_MAX}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddSubtask();
                    }
                  }}
                  placeholder="Adicionar passo..."
                  className="min-h-[44px] flex-1 rounded-xl border border-input bg-background/80 px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <button
                  type="button"
                  onClick={handleAddSubtask}
                  aria-label="Adicionar subtarefa"
                  className="spring-press flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-border bg-secondary text-secondary-foreground transition-colors hover:bg-accent"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {subtasks.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {subtasks.map((sub) => (
                    <li
                      key={sub.id}
                      className="flex items-center gap-2 rounded-xl border border-border/80 bg-background/70 px-2 py-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSubtask(sub.id)}
                        aria-label={sub.done ? `Desmarcar ${sub.title}` : `Concluir ${sub.title}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-accent"
                      >
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded border ${
                            sub.done
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-muted-foreground/50"
                          }`}
                        >
                          {sub.done && <Check className="h-3 w-3" aria-hidden="true" />}
                        </span>
                      </button>
                      <span
                        className={`min-w-0 flex-1 text-sm ${
                          sub.done ? "text-muted-foreground line-through" : "text-foreground"
                        }`}
                      >
                        {sub.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeSubtask(sub.id)}
                        aria-label={`Remover ${sub.title}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {formError && (
              <p role="alert" className="text-sm font-medium text-destructive">
                {formError}
              </p>
            )}
          </div>
        </form>

        {/* Pinned Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 px-5 py-3.5 pb-safe">
          <div>
            {editingTask && onDelete && (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDelete()}
                    className="min-h-[40px] rounded-xl bg-destructive px-3 text-xs font-medium text-destructive-foreground hover:opacity-90"
                  >
                    Confirmar exclusão
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[40px] rounded-xl px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Excluir
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="spring-press min-h-[44px] rounded-xl border border-border bg-background/80 px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="task-editor-form"
              disabled={saving}
              className="spring-press inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {editingTask ? "Salvar" : "Criar tarefa"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
