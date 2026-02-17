import { supabase, isSupabaseConfigured } from './supabase'
import {
  dbGetProjects,
  dbPutProject,
  dbDeleteProject,
  dbGetTasks,
  dbGetTask,
  dbPutTask,
  dbDeleteTask,
} from './db'

function now() {
  return new Date().toISOString()
}

// --- Projects (local-first: IDB first, then Supabase when online) ---

/**
 * Get all projects for a user from IndexedDB, with progress from tasks.
 * @param {string} userId
 * @returns {Promise<Array<{ id: string, user_id: string, title: string, due_date: string, projectTitle: string, dueDate: string, progress: number, created_at: string, updated_at: string }>>}
 */
export async function getProjects(userId) {
  const projects = await dbGetProjects(userId)
  const withProgress = await Promise.all(
    projects.map(async (p) => {
      const tasks = await dbGetTasks(p.id)
      const total = tasks.length
      const completed = tasks.filter((t) => t.completed).length
      const progress = total > 0 ? Math.round((completed / total) * 100) : 0
      return {
        ...p,
        projectTitle: p.title,
        dueDate: p.due_date,
        progress,
      }
    })
  )
  return withProgress
}

/**
 * Create a project: write to IndexedDB, then sync to Supabase if online.
 * @param {string} userId
 * @param {{ title: string, due_date: string }} payload
 * @returns {Promise<{ id: string, user_id: string, title: string, due_date: string, created_at: string, updated_at: string }>}
 */
export async function createProject(userId, payload) {
  const id = crypto.randomUUID()
  const created_at = now()
  const updated_at = created_at
  const project = {
    id,
    user_id: userId,
    title: payload.title,
    due_date: payload.due_date,
    created_at,
    updated_at,
  }
  await dbPutProject(project)

  if (isSupabaseConfigured && supabase && navigator.onLine) {
    try {
      const { error } = await supabase
        .from('projects')
        .insert([{ id, user_id: userId, title: payload.title, due_date: payload.due_date }])
      if (!error) {
        await dbPutProject({ ...project, _synced_at: updated_at })
      }
    } catch (e) {
      console.warn('Supabase createProject failed (will sync later):', e)
    }
  }

  return project
}

/**
 * Delete a project from IndexedDB and Supabase (and cascade tasks in IDB).
 * @param {string} projectId
 * @param {string} _userId - reserved for Supabase RLS
 */
export async function deleteProject(projectId, _userId) {
  const tasks = await dbGetTasks(projectId)
  for (const t of tasks) {
    await dbDeleteTask(t.id)
  }
  await dbDeleteProject(projectId)

  if (isSupabaseConfigured && supabase && navigator.onLine) {
    try {
      await supabase.from('projects').delete().eq('id', projectId)
    } catch (e) {
      console.warn('Supabase deleteProject failed:', e)
    }
  }
}

// --- Tasks (local-first) ---

/**
 * Get all tasks for a project from IndexedDB.
 * @param {string} projectId
 * @returns {Promise<Array<{ id: string, project_id: string, title: string, completed: boolean, created_at: string, updated_at: string }>>}
 */
export async function getTasks(projectId) {
  return dbGetTasks(projectId)
}

/**
 * Create a task: write to IndexedDB, then sync to Supabase if online.
 * @param {string} projectId
 * @param {{ title: string, completed?: boolean }} payload
 * @returns {Promise<{ id: string, project_id: string, title: string, completed: boolean, created_at: string, updated_at: string }>}
 */
export async function createTask(projectId, payload) {
  const id = crypto.randomUUID()
  const created_at = now()
  const updated_at = created_at
  const completed = payload.completed ?? false
  const task = {
    id,
    project_id: projectId,
    title: payload.title,
    completed,
    created_at,
    updated_at,
  }
  await dbPutTask(task)

  if (isSupabaseConfigured && supabase && navigator.onLine) {
    try {
      const { error } = await supabase.from('tasks').insert([
        { id, project_id: projectId, title: payload.title, completed },
      ])
      if (!error) {
        await dbPutTask({ ...task, _synced_at: updated_at })
      }
    } catch (e) {
      console.warn('Supabase createTask failed (will sync later):', e)
    }
  }

  return task
}

/**
 * Update a task (e.g. completed). Write to IndexedDB, then Supabase if online.
 * @param {string} taskId
 * @param {{ completed?: boolean }} payload
 */
export async function updateTask(taskId, payload) {
  const existing = await dbGetTask(taskId)
  if (!existing) return
  const updated_at = now()
  const updated = { ...existing, ...payload, updated_at }
  await dbPutTask(updated)

  if (isSupabaseConfigured && supabase && navigator.onLine) {
    try {
      const { error } = await supabase.from('tasks').update({ ...payload, updated_at }).eq('id', taskId)
      if (!error) {
        await dbPutTask({ ...updated, _synced_at: updated_at })
      }
    } catch (e) {
      console.warn('Supabase updateTask failed (will sync later):', e)
    }
  }
}

/**
 * Delete a task from IndexedDB and Supabase if online.
 * @param {string} taskId
 */
export async function deleteTask(taskId) {
  await dbDeleteTask(taskId)
  if (isSupabaseConfigured && supabase && navigator.onLine) {
    try {
      await supabase.from('tasks').delete().eq('id', taskId)
    } catch (e) {
      console.warn('Supabase deleteTask failed:', e)
    }
  }
}
