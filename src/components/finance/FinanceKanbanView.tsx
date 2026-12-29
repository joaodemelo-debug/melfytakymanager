import { useState } from "react";
import { ArrowLeft, ArrowRight, Plus, Repeat } from "lucide-react";
import {
  formatBRL,
  formatShortDate,
  isFinanceTaskOverdue,
  RECURRENCE_LABELS,
  STATUS_META,
  TAG_META,
  type FinanceTask,
  type FinanceTaskStatus,
} from "@/lib/finance-types";

interface FinanceKanbanViewProps {
  tasks: FinanceTask[];
  onSelectTask: (task: FinanceTask) => void;
  onMoveStatus: (task: FinanceTask, nextStatus: FinanceTaskStatus) => void;
  onCreateInStatus: (status: FinanceTaskStatus) => void;
}

const COLUMNS: FinanceTaskStatus[] = ["todo", "doing", "done"];

export function FinanceKanbanView({
  tasks,
  onSelectTask,
  onMoveStatus,
  onCreateInStatus,
}: FinanceKanbanViewProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [hoverStatus, setHoverStatus] = useState<FinanceTaskStatus | null>(null);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {COLUMNS.map((status, colIndex) => {
        const meta = STATUS_META[status];
        const colTasks = tasks.filter((t) => t.status === status);
        const colImpact = colTasks.reduce((sum, t) => sum + (t.estimatedImpact || 0), 0);
        const isOver = hoverStatus === status;

        return (
          <section
            key={status}
            aria-label={`Coluna ${meta.label}`}
            onDragOver={(e) => {
              e.preventDefault();
              setHoverStatus(status);
            }}
            onDragLeave={() => {
              if (hoverStatus === status) setHoverStatus(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData("text/plain") || draggedId;
              setHoverStatus(null);
              setDraggedId(null);
              if (!id) return;
              const target = tasks.find((t) => t.id === id);
              if (target && target.status !== status) {
                onMoveStatus(target, status);
              }
            }}
            className={`melfy-glass-card flex flex-col rounded-2xl p-3 transition-colors ${
              isOver ? "border-primary/70 ring-1 ring-primary/40" : ""
            }`}
          >
            <header className="mb-3 flex items-center justify-between gap-2 px-1">
              <div className="flex min-w-0 items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} aria-hidden="true" />
                <h2 className="truncate font-display text-sm font-bold text-foreground">
                  {meta.label}
                </h2>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {colTasks.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onCreateInStatus(status)}
                aria-label={`Adicionar tarefa em ${meta.label}`}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </header>

            {colImpact > 0 && (
              <p className="mb-2.5 px-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                Impacto: {formatBRL(colImpact)}
              </p>
            )}

            <div className="flex flex-1 flex-col gap-2.5">
              {colTasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/80 px-3 py-6 text-center text-xs text-muted-foreground">
                  Solte tarefas aqui
                </div>
              ) : (
                colTasks.map((task) => {
                  const tagInfo = TAG_META[task.tag];
                  const overdue = isFinanceTaskOverdue(task);
                  const prevStatus = COLUMNS[colIndex - 1];
                  const nextStatus = COLUMNS[colIndex + 1];

                  return (
                    <article
                      key={task.id}
                      draggable
                      onDragStart={(e) => {
                        setDraggedId(task.id);
                        e.dataTransfer.setData("text/plain", task.id);
                      }}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setHoverStatus(null);
                      }}
                      className={`group rounded-xl border border-border/80 bg-card/85 p-3 transition-all hover:border-primary/45 ${
                        draggedId === task.id ? "opacity-50" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectTask(task)}
                        className="w-full text-left"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3
                            className={`text-sm font-medium leading-snug ${
                              task.status === "done"
                                ? "line-through text-muted-foreground"
                                : "text-foreground"
                            }`}
                          >
                            {task.title}
                          </h3>
                          <span
                            className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${tagInfo.dotClass}`}
                            title={tagInfo.label}
                            aria-hidden="true"
                          />
                        </div>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span
                            className={`tabular-nums ${
                              overdue
                                ? "font-semibold text-rose-600 dark:text-rose-400"
                                : "text-muted-foreground"
                            }`}
                          >
                            {formatShortDate(task.dueDate)}
                          </span>
                          <span className="font-mono font-semibold text-foreground tabular-nums">
                            {task.estimatedImpact > 0 ? formatBRL(task.estimatedImpact) : "—"}
                          </span>
                        </div>
                      </button>

                      <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2">
                        <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${tagInfo.textClass}`}>
                          {tagInfo.label}
                          {task.recurrence !== "none" && (
                            <span className="inline-flex items-center gap-0.5 text-muted-foreground">
                              <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                              {RECURRENCE_LABELS[task.recurrence]}
                            </span>
                          )}
                        </span>
                        <div className="flex items-center gap-1">
                          {prevStatus && (
                            <button
                              type="button"
                              onClick={() => onMoveStatus(task, prevStatus)}
                              aria-label={`Mover ${task.title} para ${STATUS_META[prevStatus].label}`}
                              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                          {nextStatus && (
                            <button
                              type="button"
                              onClick={() => onMoveStatus(task, nextStatus)}
                              aria-label={`Mover ${task.title} para ${STATUS_META[nextStatus].label}`}
                              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
