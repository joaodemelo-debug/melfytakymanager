import {
  deleteDoc,
  doc,
  runTransaction,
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
  normalizeAlarmOffset,
  normalizeCategory,
  sanitizeSubtasks,
  sanitizeTags,
  type AlarmSound,
  type DefaultLandingView,
  type ProjectColor,
  type SubtaskItem,
  type TaskCategory,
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

const pendingProfileEnsures = new Map<string, Promise<UserProfile | null>>();

export async function ensureUserProfile(
  uid: string,
  email: string,
  fallbackDisplayName: string,
): Promise<UserProfile | null> {
  const existingPromise = pendingProfileEnsures.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<UserProfile | null> => {
    const client = getFirebaseClient();
    if (!client) return null;
    const path = `users/${uid}`;
    const ref = doc(client.db, "users", uid);
    try {
      const cleanName =
        fallbackDisplayName.trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || "Usuário";
      const cleanEmail = (email || client.auth.currentUser?.email || "")
        .trim()
        .slice(0, BLUEPRINT_LIMITS.EMAIL_MAX);

      const profile = await runTransaction(client.db, async (tx) => {
        const snap = await tx.get(ref);
        if (snap.exists()) {
          return snap.data() as UserProfile;
        }
        const payload = {
          ownerId: uid,
          displayName: cleanName,
          email: cleanEmail,
          theme: "system" as ThemePreference,
          defaultPriority: "medium" as TaskPriority,
          defaultView: "today" as DefaultLandingView,
          whatsappPhone: "",
          alarmSound: "chime" as AlarmSound,
          remindersEnabled: true,
          demoSeeded: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        tx.set(ref, payload);
        return {
          ownerId: uid,
          displayName: cleanName,
          email: cleanEmail,
          theme: "system" as ThemePreference,
          defaultPriority: "medium" as TaskPriority,
          defaultView: "today" as DefaultLandingView,
          whatsappPhone: "",
          alarmSound: "chime" as AlarmSound,
          remindersEnabled: true,
          demoSeeded: false,
        };
      });
      return profile;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      pendingProfileEnsures.delete(uid);
    }
  })();

  pendingProfileEnsures.set(uid, task);
  return task;
}

export async function updateUserPreferences(updates: {
  displayName: string;
  theme: ThemePreference;
  defaultPriority: TaskPriority;
  defaultView: DefaultLandingView;
  whatsappPhone: string;
  alarmSound: AlarmSound;
  remindersEnabled: boolean;
}) {
  const { db, user } = requireClientDb();
  const path = `users/${user.uid}`;
  const cleanName = updates.displayName.trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
  if (!cleanName) {
    throw new Error("Informe um nome de exibição válido.");
  }
  const cleanPhone = updates.whatsappPhone.trim().slice(0, BLUEPRINT_LIMITS.WHATSAPP_MAX);
  if (cleanPhone && !BLUEPRINT_LIMITS.PHONE_PATTERN.test(cleanPhone)) {
    throw new Error("Número de WhatsApp inválido. Use apenas números, +, espaço ou hífen.");
  }
  try {
    await updateDoc(doc(db, "users", user.uid), {
      displayName: cleanName,
      theme: updates.theme,
      defaultPriority: updates.defaultPriority,
      defaultView: updates.defaultView,
      whatsappPhone: cleanPhone,
      alarmSound: updates.alarmSound,
      remindersEnabled: updates.remindersEnabled,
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
  category: TaskCategory;
  dueDate: string;
  dueTime: string;
  alarmEnabled: boolean;
  alarmMinutesBefore: number;
  calendarEventId?: string;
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
      category: normalizeCategory(input.category),
      dueDate,
      dueTime,
      alarmEnabled: Boolean(input.alarmEnabled && dueDate && dueTime),
      alarmMinutesBefore: normalizeAlarmOffset(input.alarmMinutesBefore),
      calendarEventId: (input.calendarEventId ?? "").slice(0, 128),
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
      category: normalizeCategory(input.category),
      dueDate,
      dueTime,
      alarmEnabled: Boolean(input.alarmEnabled && dueDate && dueTime),
      alarmMinutesBefore: normalizeAlarmOffset(input.alarmMinutesBefore),
      calendarEventId: (input.calendarEventId ?? "").slice(0, 128),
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

export async function updateTaskCalendarEventId(
  taskId: string,
  calendarEventId: string,
): Promise<void> {
  const { db } = requireClientDb();
  const path = `tasks/${taskId}`;
  try {
    await updateDoc(doc(db, "tasks", taskId), {
      calendarEventId: calendarEventId.slice(0, 128),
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
      description: "Rotina, saúde e objetivos pessoais.",
      color: "emerald",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    projectBatch.update(doc(db, "users", user.uid), {
      demoSeeded: true,
      updatedAt: serverTimestamp(),
    });
    await projectBatch.commit();

    const taskBatch = writeBatch(db);
    const sampleTasks: TaskInput[] = [
      {
        title: "Revisar proposta trimestral com a equipe",
        notes: "Validar cronograma de entregas e alinhar responsáveis antes da reunião.",
        status: "in_progress",
        priority: "high",
        category: "trabalho",
        dueDate: today,
        dueTime: "15:00",
        alarmEnabled: true,
        alarmMinutesBefore: 15,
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
        category: "trabalho",
        dueDate: yesterday,
        dueTime: "18:00",
        alarmEnabled: false,
        alarmMinutesBefore: 0,
        projectId: workId,
        tags: ["lançamento"],
        subtasks: [],
      },
      {
        title: "Treino de corrida e alongamento",
        notes: "30 minutos ritmo leve + mobilidade.",
        status: "todo",
        priority: "medium",
        category: "saude",
        dueDate: today,
        dueTime: "18:30",
        alarmEnabled: true,
        alarmMinutesBefore: 10,
        projectId: personalId,
        tags: ["rotina"],
        subtasks: [],
      },
      {
        title: "Revisar orçamento mensal e faturas",
        notes: "Conferir assinaturas e reserva da semana.",
        status: "todo",
        priority: "medium",
        category: "financas",
        dueDate: tomorrow,
        dueTime: "10:00",
        alarmEnabled: true,
        alarmMinutesBefore: 30,
        projectId: personalId,
        tags: ["contas"],
        subtasks: [],
      },
      {
        title: "Estudar capítulo de design de sistemas",
        notes: "Anotar pontos-chave sobre hierarquia e fluidez.",
        status: "todo",
        priority: "low",
        category: "estudos",
        dueDate: inThreeDays,
        dueTime: "",
        alarmEnabled: false,
        alarmMinutesBefore: 0,
        projectId: personalId,
        tags: ["leitura"],
        subtasks: [],
      },
      {
        title: "Planejar prioridades da manhã",
        notes: "Definir as 3 entregas mais importantes do dia.",
        status: "done",
        priority: "medium",
        category: "pessoal",
        dueDate: today,
        dueTime: "08:30",
        alarmEnabled: false,
        alarmMinutesBefore: 0,
        projectId: personalId,
        tags: ["foco"],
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
        category: item.category,
        dueDate: item.dueDate,
        dueTime: item.dueTime,
        alarmEnabled: item.alarmEnabled,
        alarmMinutesBefore: item.alarmMinutesBefore,
        calendarEventId: "",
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
