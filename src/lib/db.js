import { openDB } from 'idb'

const DB_NAME = 'flowtrack'
const DB_VERSION = 1
const STORE_PROJECTS = 'projects'
const STORE_TASKS = 'tasks'

/**
 * Open the FlowTrack IndexedDB. Creates stores on first run.
 * @returns {Promise<import('idb').IDBPDatabase>}
 */
export function openFlowTrackDB() {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        const projectStore = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' })
        projectStore.createIndex('user_id', 'user_id')
        projectStore.createIndex('updated_at', 'updated_at')
      }
      if (!db.objectStoreNames.contains(STORE_TASKS)) {
        const taskStore = db.createObjectStore(STORE_TASKS, { keyPath: 'id' })
        taskStore.createIndex('project_id', 'project_id')
        taskStore.createIndex('updated_at', 'updated_at')
      }
    },
  })
}

// --- Projects ---

/**
 * @param {string} userId
 * @returns {Promise<Array<{ id: string, user_id: string, title: string, due_date: string, created_at: string, updated_at: string, _synced_at?: string }>>}
 */
export async function dbGetProjects(userId) {
  const db = await openFlowTrackDB()
  const all = await db.getAll(STORE_PROJECTS)
  return all.filter((p) => p.user_id === userId).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
}

/**
 * @param {{ id: string, user_id: string, title: string, due_date: string, created_at: string, updated_at: string, _synced_at?: string }} project
 */
export async function dbPutProject(project) {
  const db = await openFlowTrackDB()
  await db.put(STORE_PROJECTS, project)
}

/**
 * @param {string} id
 */
export async function dbDeleteProject(id) {
  const db = await openFlowTrackDB()
  await db.delete(STORE_PROJECTS, id)
}

/**
 * @param {string} userId
 * @returns {Promise<Array<{ id: string, user_id: string, title: string, due_date: string, created_at: string, updated_at: string, _synced_at?: string }>>}
 */
export async function dbGetProjectsPendingSync(userId) {
  const all = await dbGetProjects(userId)
  return all.filter((p) => !p._synced_at || (p.updated_at && p._synced_at < p.updated_at))
}

// --- Tasks ---

/**
 * @param {string} projectId
 * @returns {Promise<Array<{ id: string, project_id: string, title: string, completed: boolean, created_at: string, updated_at: string, _synced_at?: string }>>}
 */
export async function dbGetTasks(projectId) {
  const db = await openFlowTrackDB()
  const all = await db.getAll(STORE_TASKS)
  return all.filter((t) => t.project_id === projectId).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
}

/**
 * @param {string} id
 * @returns {Promise<{ id: string, project_id: string, title: string, completed: boolean, created_at: string, updated_at: string, _synced_at?: string } | undefined>}
 */
export async function dbGetTask(id) {
  const db = await openFlowTrackDB()
  return db.get(STORE_TASKS, id)
}

/**
 * @param {{ id: string, project_id: string, title: string, completed: boolean, created_at: string, updated_at: string, _synced_at?: string }} task
 */
export async function dbPutTask(task) {
  const db = await openFlowTrackDB()
  await db.put(STORE_TASKS, task)
}

/**
 * @param {string} id
 */
export async function dbDeleteTask(id) {
  const db = await openFlowTrackDB()
  await db.delete(STORE_TASKS, id)
}

/**
 * @param {string[]} projectIds
 * @returns {Promise<Array<{ id: string, project_id: string, title: string, completed: boolean, created_at: string, updated_at: string, _synced_at?: string }>>}
 */
export async function dbGetTasksPendingSync(projectIds) {
  const db = await openFlowTrackDB()
  const all = await db.getAll(STORE_TASKS)
  const forProjects = all.filter((t) => projectIds.includes(t.project_id))
  return forProjects.filter((t) => !t._synced_at || (t.updated_at && t._synced_at < t.updated_at))
}

/**
 * @param {Array<{ id: string, user_id: string, title: string, due_date: string, created_at: string, updated_at: string }>} projects
 */
export async function dbPutProjects(projects) {
  const db = await openFlowTrackDB()
  const tx = db.transaction(STORE_PROJECTS, 'readwrite')
  for (const p of projects) {
    await tx.store.put({ ...p, _synced_at: p.updated_at || p.created_at })
  }
  await tx.done
}

/**
 * @param {Array<{ id: string, project_id: string, title: string, completed: boolean, created_at: string, updated_at: string }>} tasks
 */
export async function dbPutTasks(tasks) {
  const db = await openFlowTrackDB()
  const tx = db.transaction(STORE_TASKS, 'readwrite')
  for (const t of tasks) {
    await tx.store.put({ ...t, _synced_at: t.updated_at || t.created_at })
  }
  await tx.done
}

/**
 * @param {string} userId
 * @returns {Promise<string[]>}
 */
export async function dbGetProjectIdsByUser(userId) {
  const projects = await dbGetProjects(userId)
  return projects.map((p) => p.id)
}
