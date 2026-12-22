import { useEffect, useState } from "react";
import { Check, Loader2, Plus, Trash2, X } from "lucide-react";
import {
  BLUEPRINT_LIMITS,
  createSafeId,
  getTodayKey,
  PRIORITY_LABELS,
  sanitizeSubtasks,
  sanitizeTags,
  STATUS_LABELS,
  type ProjectRecord,
  type SubtaskItem,
  type TaskPriority,
  type TaskRecord,
  type TaskStatus,
} from "@/lib/tasky-types";
import type { TaskInput } from "@/lib/tasky-data";

interface TaskEditorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTask: TaskRecord | null;
  projects: ProjectRecord[];
  defaultPriority: TaskPriority;
  defaultDate?: string;
  defaultProjectId?: string;
  defaultStatus?: TaskStatus;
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
  onSave,
  onDelete,
}: TaskEditorSheetProps) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [priority, setPriority] = useState<TaskPriority>(defaultPriority);
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [projectId, setProjectId] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setFormError("");
    setNewSubtaskTitle("");
    if (editingTask) {
      setTitle(editingTask.title);
      setNotes(editingTask.notes);
      setStatus(editingTask.status);
      setPriority(editingTask.priority);
      setDueDate(editingTask.dueDate);
      setDueTime(editingTask.dueTime);
      setProjectId(editingTask.projectId);
      setTagsText(editingTask.tags.join(", "));
      setSubtasks(editingTask.subtasks);
    } else {
      setTitle("");
      setNotes("");
      setStatus(defaultStatus);
      setPriority(defaultPriority);
      setDueDate(defaultDate);
      setDueTime("");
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
          dueDate,
          dueTime: dueDate ? dueTime : "",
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] md:items-center md:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onOpenChange(false);
      }}
      role="dialog"
      aria-modal="true"
      aria-label={editingTask ? "Editar tarefa" : "Nova tarefa"}
    >
      <div className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-border bg-card text-card-foreground shadow-xl md:max-h-[88vh] md:max-w-xl md:rounded-2xl">
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-3 md:hidden" aria-hidden="true">
          <div className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3.5">
          <h2 className="font-display text-base font-semibold text-foreground">
            {editingTask ? "Editar tarefa" : "Nova tarefa"}
          </h2>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Fechar"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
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
                className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                className="w-full resize-none rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            {/* Status & Priority segmented rows */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Status</span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
                  {(["todo", "in_progress", "done"] as TaskStatus[]).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setStatus(option)}
                      className={`min-h-[38px] rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap ${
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
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
                  {(["low", "medium", "high"] as TaskPriority[]).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setPriority(option)}
                      className={`min-h-[38px] rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap ${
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

            {/* Date, Time & Project */}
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
                  onChange={(e) => setDueDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                  onChange={(e) => setDueTime(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground tabular-nums disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="task-project" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Projeto
                </label>
                <select
                  id="task-project"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Sem projeto (Inbox)</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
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
                  className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </div>

            {/* Subtasks checklist */}
            <div className="border-t border-border pt-4">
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
                  className="min-h-[44px] flex-1 rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <button
                  type="button"
                  onClick={handleAddSubtask}
                  aria-label="Adicionar subtarefa"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-secondary text-secondary-foreground transition-colors hover:bg-accent"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {subtasks.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {subtasks.map((sub) => (
                    <li
                      key={sub.id}
                      className="flex items-center gap-2 rounded-lg border border-border bg-background px-2 py-1.5"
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-5 py-3.5 pb-safe">
          <div>
            {editingTask && onDelete && (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDelete()}
                    className="min-h-[40px] rounded-lg bg-destructive px-3 text-xs font-medium text-destructive-foreground hover:opacity-90"
                  >
                    Confirmar exclusão
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[40px] rounded-lg px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10"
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
              className="min-h-[44px] rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="task-editor-form"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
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
