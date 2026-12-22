import { Check, ChevronRight, Clock, ListChecks, Pencil, Trash2 } from "lucide-react";
import {
  formatDueDateLabel,
  isTaskOverdue,
  PRIORITY_LABELS,
  PROJECT_COLORS,
  STATUS_LABELS,
  type ProjectRecord,
  type TaskRecord,
  type TaskStatus,
} from "@/lib/tasky-types";

interface TaskRowProps {
  task: TaskRecord;
  project?: ProjectRecord | undefined;
  onToggleDone: (task: TaskRecord) => void;
  onEdit: (task: TaskRecord) => void;
  onDelete: (task: TaskRecord) => void;
  onStatusChange?: (task: TaskRecord, status: TaskStatus) => void;
}

const PRIORITY_TEXT_CLASS: Record<TaskRecord["priority"], string> = {
  high: "text-red-600 dark:text-red-400 font-medium",
  medium: "text-amber-600 dark:text-amber-400 font-medium",
  low: "text-emerald-700 dark:text-emerald-400 font-medium",
};

export function TaskRow({ task, project, onToggleDone, onEdit, onDelete }: TaskRowProps) {
  const isDone = task.status === "done";
  const overdue = isTaskOverdue(task);
  const dueLabel = formatDueDateLabel(task.dueDate, task.dueTime);
  const subtaskDoneCount = task.subtasks.filter((s) => s.done).length;
  const hasSubtasks = task.subtasks.length > 0;
  const projectTone = project ? PROJECT_COLORS[project.color] : null;

  return (
    <article
      className={`group flex min-h-[58px] items-start gap-2 rounded-xl border border-border bg-card px-2 py-2.5 transition-colors hover:border-primary/30 sm:px-3 ${
        isDone ? "opacity-75" : ""
      }`}
    >
      {/* 44x44 minimum touch target checkbox */}
      <button
        type="button"
        onClick={() => onToggleDone(task)}
        aria-label={isDone ? `Reabrir tarefa ${task.title}` : `Concluir tarefa ${task.title}`}
        className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-full border transition-colors ${
            isDone
              ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
              : task.priority === "high"
                ? "border-red-500 dark:border-red-400"
                : task.priority === "medium"
                  ? "border-amber-500 dark:border-amber-400"
                  : "border-muted-foreground/50"
          }`}
        >
          {isDone && <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />}
        </span>
      </button>

      {/* Main tappable content opens editor */}
      <button
        type="button"
        onClick={() => onEdit(task)}
        className="min-w-0 flex-1 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
      >
        <div className="flex items-start justify-between gap-3">
          <h3
            className={`text-[15px] font-medium leading-snug break-words ${
              isDone ? "text-muted-foreground line-through" : "text-foreground"
            }`}
          >
            {task.title}
          </h3>
        </div>

        {task.notes && (
          <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{task.notes}</p>
        )}

        {/* Clean unboxed inline metadata with typographic separators */}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className={PRIORITY_TEXT_CLASS[task.priority]}>
            Prioridade {PRIORITY_LABELS[task.priority].toLowerCase()}
          </span>

          {task.status === "in_progress" && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-primary font-medium">{STATUS_LABELS.in_progress}</span>
            </>
          )}

          {project && projectTone && (
            <>
              <span aria-hidden="true">·</span>
              <span className={`font-medium ${projectTone.text}`}>{project.name}</span>
            </>
          )}

          {dueLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 tabular-nums ${
                  overdue ? "font-medium text-red-600 dark:text-red-400" : ""
                }`}
              >
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                {overdue ? `Atrasada (${dueLabel})` : dueLabel}
              </span>
            </>
          )}

          {hasSubtasks && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <ListChecks className="h-3 w-3 shrink-0" aria-hidden="true" />
                {subtaskDoneCount}/{task.subtasks.length}
              </span>
            </>
          )}

          {task.tags.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[180px]">{task.tags.join(", ")}</span>
            </>
          )}
        </div>
      </button>

      {/* Right actions: Desktop quick edit/delete, Mobile subtle disclosure */}
      <div className="flex shrink-0 items-center self-center">
        <div className="hidden items-center gap-1 sm:flex sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-within:opacity-100">
          <button
            type="button"
            onClick={() => onEdit(task)}
            aria-label={`Editar tarefa ${task.title}`}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(task)}
            aria-label={`Excluir tarefa ${task.title}`}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => onEdit(task)}
          aria-label={`Abrir detalhes de ${task.title}`}
          className="flex min-h-[44px] min-w-[36px] items-center justify-center text-muted-foreground sm:hidden"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
