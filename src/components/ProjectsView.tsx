import { FolderPlus, Pencil, ArrowRight } from "lucide-react";
import { PROJECT_COLORS, type ProjectRecord, type TaskRecord } from "@/lib/tasky-types";

interface ProjectsViewProps {
  projects: ProjectRecord[];
  tasks: TaskRecord[];
  onCreateProject: () => void;
  onEditProject: (project: ProjectRecord) => void;
  onOpenProjectTasks: (projectId: string) => void;
}

export function ProjectsView({
  projects,
  tasks,
  onCreateProject,
  onEditProject,
  onOpenProjectTasks,
}: ProjectsViewProps) {
  return (
    <div className="animate-ios-view space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Agrupe tarefas por área da vida, cliente ou objetivo e acompanhe o progresso.
        </p>
        <button
          type="button"
          onClick={onCreateProject}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 whitespace-nowrap shrink-0"
        >
          <FolderPlus className="h-4 w-4" aria-hidden="true" />
          Novo projeto
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center">
          <p className="font-display text-base font-semibold text-foreground">
            Nenhum projeto criado ainda
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Crie listas como Trabalho, Pessoal ou Finanças para organizar suas tarefas.
          </p>
          <button
            type="button"
            onClick={onCreateProject}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <FolderPlus className="h-4 w-4" aria-hidden="true" />
            Criar primeiro projeto
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => {
            const projectTasks = tasks.filter((t) => t.projectId === project.id);
            const total = projectTasks.length;
            const done = projectTasks.filter((t) => t.status === "done").length;
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            const tone = PROJECT_COLORS[project.color];

            return (
              <article
                key={project.id}
                className="liquid-glass flex flex-col rounded-3xl p-5 transition-colors hover:border-primary/35"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className={`font-display text-base font-semibold truncate ${tone.text}`}>
                      {project.name}
                    </h2>
                    <p className="mt-1 line-clamp-2 min-h-[2.25rem] text-xs leading-relaxed text-muted-foreground">
                      {project.description || "Sem descrição."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEditProject(project)}
                    aria-label={`Editar projeto ${project.name}`}
                    className="flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="mt-5">
                  <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                    <span>
                      {done} de {total} concluídas
                    </span>
                    <span className="font-mono font-medium text-foreground">{pct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-transform origin-left ${tone.bar}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 border-t border-border pt-3">
                  <button
                    type="button"
                    onClick={() => onOpenProjectTasks(project.id)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                  >
                    Ver tarefas
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
