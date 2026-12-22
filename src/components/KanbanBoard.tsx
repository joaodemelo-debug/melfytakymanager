import { useState } from "react";
import { ArrowRight, Clock, ListChecks, Plus } from "lucide-react";
import {
  CATEGORY_META,
  formatDueDateLabel,
  isTaskOverdue,
  normalizeCategory,
  PRIORITY_LABELS,
  PROJECT_COLORS,
  STATUS_LABELS,
  type ProjectRecord,
  type TaskRecord,
  type TaskStatus,
} from "@/lib/tasky-types";

interface KanbanBoardProps {
  tasks: TaskRecord[];
  projectsById: Map<string, ProjectRecord>;
  onMoveStatus: (task: TaskRecord, nextStatus: TaskStatus) => void;
  onEditTask: (task: TaskRecord) => void;
  onCreateInStatus: (status: TaskStatus) => void;
}

const COLUMNS: Array<{ status: TaskStatus; title: string; subtitle: string }> = [
  { status: "todo", title: "A fazer", subtitle: "Planejadas e pendentes" },
  { status: "in_progress", title: "Em progresso", subtitle: "Em andamento agora" },
  { status: "done", title: "Concluído", subtitle: "Finalizadas recentemente" },
];

export function KanbanBoard({
  tasks,
  projectsById,
  onMoveStatus,
  onEditTask,
  onCreateInStatus,
}: KanbanBoardProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<TaskStatus | null>(null);
  const [mobileColumn, setMobileColumn] = useState<TaskStatus>("todo");

  const getColumnTasks = (status: TaskStatus) => tasks.filter((t) => t.status === status);

  const handleDrop = (targetStatus: TaskStatus) => {
    setDropTarget(null);
    if (!draggingId) return;
    const task = tasks.find((t) => t.id === draggingId);
    setDraggingId(null);
    if (!task || task.status === targetStatus) return;
    onMoveStatus(task, targetStatus);
  };

  return (
    <div className="animate-ios-view space-y-4">
      {/* Mobile Column Switcher */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 md:hidden">
        {COLUMNS.map((col) => {
          const count = getColumnTasks(col.status).length;
          const active = mobileColumn === col.status;
          return (
            <button
              key={col.status}
              type="button"
              onClick={() => setMobileColumn(col.status)}
              className={`min-h-[42px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {col.status === "in_progress" ? "Progresso" : col.title}{" "}
              <span className="font-mono tabular-nums text-[11px] opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Responsive Board Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {COLUMNS.map((column) => {
          const colTasks = getColumnTasks(column.status);
          const isDropHere = dropTarget === column.status;
          const hiddenOnMobile = mobileColumn !== column.status ? "hidden md:flex" : "flex";

          return (
            <section
              key={column.status}
              onDragOver={(e) => {
                e.preventDefault();
                setDropTarget(column.status);
              }}
              onDragLeave={() => setDropTarget((prev) => (prev === column.status ? null : prev))}
              onDrop={() => handleDrop(column.status)}
              className={`${hiddenOnMobile} liquid-glass min-h-[280px] flex-col rounded-3xl p-3 transition-colors ${
                isDropHere
                  ? "border-primary bg-primary/10"
                  : ""
              }`}
            >
              <header className="mb-3 flex items-center justify-between gap-2 px-1">
                <div>
                  <h2 className="font-display text-sm font-semibold text-foreground">
                    {column.title}{" "}
                    <span className="ml-1 font-mono text-xs font-normal text-muted-foreground tabular-nums">
                      {colTasks.length}
                    </span>
                  </h2>
                  <p className="text-xs text-muted-foreground">{column.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onCreateInStatus(column.status)}
                  aria-label={`Adicionar tarefa em ${column.title}`}
                  className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </header>

              {colTasks.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border/80 p-6 text-center">
                  <p className="text-xs text-muted-foreground">Nenhuma tarefa aqui</p>
                  <button
                    type="button"
                    onClick={() => onCreateInStatus(column.status)}
                    className="mt-2 min-h-[36px] text-xs font-medium text-primary hover:underline"
                  >
                    + Adicionar
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {colTasks.map((task) => {
                    const project = task.projectId ? projectsById.get(task.projectId) : undefined;
                    const overdue = isTaskOverdue(task);
                    const dueLabel = formatDueDateLabel(task.dueDate, task.dueTime);
                    const nextStatus: TaskStatus =
                      column.status === "todo"
                        ? "in_progress"
                        : column.status === "in_progress"
                          ? "done"
                          : "todo";
                    const nextLabel =
                      column.status === "todo"
                        ? "Iniciar"
                        : column.status === "in_progress"
                          ? "Concluir"
                          : "Reabrir";

                    return (
                      <article
                        key={task.id}
                        draggable
                        onDragStart={() => setDraggingId(task.id)}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDropTarget(null);
                        }}
                        className={`rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-primary/40 ${
                          draggingId === task.id ? "opacity-50" : "cursor-grab active:cursor-grabbing"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                        >
                          <h3
                            className={`text-sm font-medium leading-snug ${
                              task.status === "done"
                                ? "text-muted-foreground line-through"
                                : "text-foreground"
                            }`}
                          >
                            {task.title}
                          </h3>
                          {task.notes && (
                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                              {task.notes}
                            </p>
                          )}
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            <span className={`font-medium ${CATEGORY_META[normalizeCategory(task.category)].textClass}`}>
                              {CATEGORY_META[normalizeCategory(task.category)].label}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                task.priority === "high"
                                  ? "font-medium text-red-600 dark:text-red-400"
                                  : task.priority === "medium"
                                    ? "font-medium text-amber-600 dark:text-amber-400"
                                    : "font-medium text-emerald-700 dark:text-emerald-400"
                              }
                            >
                              {PRIORITY_LABELS[task.priority]}
                            </span>
                            {project && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className={`font-medium ${PROJECT_COLORS[project.color].text}`}>
                                  {project.name}
                                </span>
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
                                  <Clock className="h-3 w-3" aria-hidden="true" />
                                  {dueLabel}
                                </span>
                              </>
                            )}
                            {task.subtasks.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <ListChecks className="h-3 w-3" aria-hidden="true" />
                                  {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}
                                </span>
                              </>
                            )}
                          </div>
                        </button>

                        <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
                          <span className="text-[11px] text-muted-foreground">
                            {STATUS_LABELS[task.status]}
                          </span>
                          <button
                            type="button"
                            onClick={() => onMoveStatus(task, nextStatus)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-md px-2 text-xs font-medium text-primary transition-colors hover:bg-primary/10 whitespace-nowrap"
                          >
                            {nextLabel}
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
