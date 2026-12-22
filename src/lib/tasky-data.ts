import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseClient, handleFirestoreError, OperationType } from "./firebase";
import {
  addDaysToKey,
  BLUEPRINT_LIMITS,
  createSafeId,
  getTodayKey,
  sanitizeSubtasks,
  sanitizeTags,
  type DefaultLandingView,
  type ProjectColor,
  type SubtaskItem,
  type TaskPriority,
  type TaskRecord,
  type TaskStatus,
  type ThemePreference,
  type UserProfile,
} from "./tasky-types";

function requireClientDb() {
  const client = getFirebaseClient();
  if (!client || !client.auth.currentUser) {
    throw new Error("Usuário não autenticado.");
  }
  return {
    db: client.db,
    user: client.auth.currentUser,
  };
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  fallbackDisplayName: string,
): Promise<UserProfile | null> {
  const client = getFirebaseClient();
  if (!client) return null;
  const path = `users/${uid}`;
  const ref = doc(client.db, "users", uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const cleanName =
      fallbackDisplayName.trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || "Usuário";
    const cleanEmail = email.trim().slice(0, BLUEPRINT_LIMITS.EMAIL_MAX);
    const payload = {
      ownerId: uid,
      displayName: cleanName,
      email: cleanEmail,
      theme: "system" as ThemePreference,
      defaultPriority: "medium" as TaskPriority,
      defaultView: "today" as DefaultLandingView,
      demoSeeded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      ownerId: uid,
      displayName: cleanName,
      email: cleanEmail,
      theme: "system",
      defaultPriority: "medium",
      defaultView: "today",
      demoSeeded: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(updates: {
  displayName: string;
  theme: ThemePreference;
  defaultPriority: TaskPriority;
  defaultView: DefaultLandingView;
}) {
  const { db, user } = requireClientDb();
  const path = `users/${user.uid}`;
  const cleanName = updates.displayName.trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
  if (!cleanName) {
    throw new Error("Informe um nome de exibição válido.");
  }
  try {
    await updateDoc(doc(db, "users", user.uid), {
      displayName: cleanName,
      theme: updates.theme,
      defaultPriority: updates.defaultPriority,
      defaultView: updates.defaultView,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface ProjectInput {
  name: string;
  description: string;
  color: ProjectColor;
}

export async function createProject(input: ProjectInput): Promise<string> {
  const { db, user } = requireClientDb();
  const projectId = createSafeId("proj");
  const path = `projects/${projectId}`;
  const cleanName = input.name.trim().slice(0, BLUEPRINT_LIMITS.PROJECT_NAME_MAX);
  if (!cleanName) {
    throw new Error("Informe o nome do projeto.");
  }
  const cleanDescription = input.description.trim().slice(0, BLUEPRINT_LIMITS.PROJECT_DESC_MAX);
  try {
    await setDoc(doc(db, "projects", projectId), {
      ownerId: user.uid,
      name: cleanName,
      description: cleanDescription,
      color: input.color,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return projectId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProject(projectId: string, input: ProjectInput): Promise<void> {
  const { db } = requireClientDb();
  const path = `projects/${projectId}`;
  const cleanName = input.name.trim().slice(0, BLUEPRINT_LIMITS.PROJECT_NAME_MAX);
  if (!cleanName) {
    throw new Error("Informe o nome do projeto.");
  }
  const cleanDescription = input.description.trim().slice(0, BLUEPRINT_LIMITS.PROJECT_DESC_MAX);
  try {
    await updateDoc(doc(db, "projects", projectId), {
      name: cleanName,
      description: cleanDescription,
      color: input.color,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProjectAndUnlinkTasks(
  projectId: string,
  linkedTasks: TaskRecord[],
): Promise<void> {
  const { db } = requireClientDb();
  const path = `projects/${projectId}`;
  try {
    const batch = writeBatch(db);
    for (const task of linkedTasks) {
      batch.update(doc(db, "tasks", task.id), {
        projectId: "",
        updatedAt: serverTimestamp(),
      });
    }
    batch.delete(doc(db, "projects", projectId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface TaskInput {
  title: string;
  notes: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  dueTime: string;
  projectId: string;
  tags: string[];
  subtasks: SubtaskItem[];
}

export async function createTask(input: TaskInput): Promise<string> {
  const { db, user } = requireClientDb();
  const taskId = createSafeId("task");
  const path = `tasks/${taskId}`;
  const cleanTitle = input.title.trim().slice(0, BLUEPRINT_LIMITS.TASK_TITLE_MAX);
  if (!cleanTitle) {
    throw new Error("Informe o título da tarefa.");
  }
  const dueDate = BLUEPRINT_LIMITS.DATE_PATTERN.test(input.dueDate) ? input.dueDate : "";
  const dueTime = BLUEPRINT_LIMITS.TIME_PATTERN.test(input.dueTime) ? input.dueTime : "";
  const projectId = BLUEPRINT_LIMITS.ID_PATTERN.test(input.projectId) ? input.projectId : "";

  try {
    await setDoc(doc(db, "tasks", taskId), {
      ownerId: user.uid,
      title: cleanTitle,
      notes: input.notes.trim().slice(0, BLUEPRINT_LIMITS.TASK_NOTES_MAX),
      status: input.status,
      priority: input.priority,
      dueDate,
      dueTime,
      projectId,
      tags: sanitizeTags(input.tags),
      subtasks: sanitizeSubtasks(input.subtasks),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return taskId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTask(taskId: string, input: TaskInput): Promise<void> {
  const { db } = requireClientDb();
  const path = `tasks/${taskId}`;
  const cleanTitle = input.title.trim().slice(0, BLUEPRINT_LIMITS.TASK_TITLE_MAX);
  if (!cleanTitle) {
    throw new Error("Informe o título da tarefa.");
  }
  const dueDate = BLUEPRINT_LIMITS.DATE_PATTERN.test(input.dueDate) ? input.dueDate : "";
  const dueTime = BLUEPRINT_LIMITS.TIME_PATTERN.test(input.dueTime) ? input.dueTime : "";
  const projectId = BLUEPRINT_LIMITS.ID_PATTERN.test(input.projectId) ? input.projectId : "";

  try {
    await updateDoc(doc(db, "tasks", taskId), {
      title: cleanTitle,
      notes: input.notes.trim().slice(0, BLUEPRINT_LIMITS.TASK_NOTES_MAX),
      status: input.status,
      priority: input.priority,
      dueDate,
      dueTime,
      projectId,
      tags: sanitizeTags(input.tags),
      subtasks: sanitizeSubtasks(input.subtasks),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTaskStatus(taskId: string, status: TaskStatus): Promise<void> {
  const { db } = requireClientDb();
  const path = `tasks/${taskId}`;
  try {
    await updateDoc(doc(db, "tasks", taskId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTaskSubtasks(taskId: string, subtasks: SubtaskItem[]): Promise<void> {
  const { db } = requireClientDb();
  const path = `tasks/${taskId}`;
  try {
    await updateDoc(doc(db, "tasks", taskId), {
      subtasks: sanitizeSubtasks(subtasks),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTask(taskId: string): Promise<void> {
  const { db } = requireClientDb();
  const path = `tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, "tasks", taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearCompletedTasks(completedTasks: TaskRecord[]): Promise<void> {
  if (completedTasks.length === 0) return;
  const { db } = requireClientDb();
  try {
    const batch = writeBatch(db);
    for (const task of completedTasks.slice(0, 100)) {
      batch.delete(doc(db, "tasks", task.id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, "tasks");
  }
}

// Guarded one-time sample seeding (<= 10 docs total, explicit user action only)
export async function seedSampleWorkspace(): Promise<void> {
  const { db, user } = requireClientDb();
  const today = getTodayKey();
  const tomorrow = addDaysToKey(today, 1);
  const inThreeDays = addDaysToKey(today, 3);
  const yesterday = addDaysToKey(today, -1);

  const workId = createSafeId("proj");
  const personalId = createSafeId("proj");

  try {
    const projectBatch = writeBatch(db);
    projectBatch.set(doc(db, "projects", workId), {
      ownerId: user.uid,
      name: "Trabalho",
      description: "Entregas prioritárias e reuniões da semana.",
      color: "blue",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    projectBatch.set(doc(db, "projects", personalId), {
      ownerId: user.uid,
      name: "Pessoal",
      description: "Rotina, compras e objetivos pessoais.",
      color: "emerald",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    projectBatch.update(doc(db, "users", user.uid), {
      demoSeeded: true,
      updatedAt: serverTimestamp(),
    });
    await projectBatch.commit();

    // Separate batch after projects exist so Firestore exists()/get() rules pass cleanly.
    const taskBatch = writeBatch(db);
    const sampleTasks: Array<Omit<TaskInput, "subtasks"> & { subtasks: SubtaskItem[] }> = [
      {
        title: "Revisar proposta trimestral com a equipe",
        notes: "Validar cronograma de entregas e alinhar responsáveis antes da reunião.",
        status: "in_progress",
        priority: "high",
        dueDate: today,
        dueTime: "15:00",
        projectId: workId,
        tags: ["estratégia", "reunião"],
        subtasks: [
          { id: createSafeId("sub"), title: "Atualizar números do mês", done: true },
          { id: createSafeId("sub"), title: "Preparar pauta resumida", done: false },
        ],
      },
      {
        title: "Finalizar checklist de lançamento",
        notes: "Confirmar textos da página inicial e testes em tela mobile.",
        status: "todo",
        priority: "high",
        dueDate: yesterday,
        dueTime: "18:00",
        projectId: workId,
        tags: ["lançamento"],
        subtasks: [],
      },
      {
        title: "Responder e-mails pendentes de clientes",
        notes: "",
        status: "todo",
        priority: "medium",
        dueDate: today,
        dueTime: "11:30",
        projectId: workId,
        tags: ["suporte"],
        subtasks: [],
      },
      {
        title: "Comprar mantimentos para a semana",
        notes: "Frutas, café em grãos, aveia e vegetais.",
        status: "todo",
        priority: "low",
        dueDate: tomorrow,
        dueTime: "",
        projectId: personalId,
        tags: ["casa"],
        subtasks: [],
      },
      {
        title: "Organizar leitura técnica do fim de semana",
        notes: "Separar artigos sobre produtividade e design de interfaces.",
        status: "todo",
        priority: "low",
        dueDate: inThreeDays,
        dueTime: "",
        projectId: personalId,
        tags: ["estudo"],
        subtasks: [],
      },
      {
        title: "Planejar prioridades da manhã",
        notes: "Definir as 3 entregas mais importantes do dia.",
        status: "done",
        priority: "medium",
        dueDate: today,
        dueTime: "08:30",
        projectId: personalId,
        tags: ["rotina"],
        subtasks: [],
      },
    ];

    for (const item of sampleTasks) {
      const taskId = createSafeId("task");
      taskBatch.set(doc(db, "tasks", taskId), {
        ownerId: user.uid,
        title: item.title,
        notes: item.notes,
        status: item.status,
        priority: item.priority,
        dueDate: item.dueDate,
        dueTime: item.dueTime,
        projectId: item.projectId,
        tags: item.tags,
        subtasks: item.subtasks,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await taskBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, "tasks");
  }
}
