import { supabase, isSupabaseConfigured } from './supabase'
import {
  dbGetProjectsPendingSync,
  dbGetTasksPendingSync,
  dbGetProjectIdsByUser,
  dbPutProject,
  dbPutTask,
  dbPutProjects,
  dbPutTasks,
} from './db'

/**
 * Push local changes (IndexedDB) to Supabase. Then pull remote into IndexedDB.
 * @param {string} userId
 * @returns {Promise<void>}
 */
export async function runSync(userId) {
  if (!isSupabaseConfigured || !supabase || !navigator.onLine) return

  // Push: projects and tasks pending sync
  const projectsPending = await dbGetProjectsPendingSync(userId)
  for (const p of projectsPending) {
    try {
      const { error } = await supabase.from('projects').upsert(
        {
          id: p.id,
          user_id: p.user_id,
          title: p.title,
          due_date: p.due_date,
          updated_at: p.updated_at,
        },
        { onConflict: 'id' }
      )
      if (!error) {
        await dbPutProject({ ...p, _synced_at: p.updated_at || p.created_at })
      }
    } catch (e) {
      console.warn('Sync push project failed:', p.id, e)
    }
  }

  const projectIds = await dbGetProjectIdsByUser(userId)
  const tasksPending = await dbGetTasksPendingSync(projectIds)
  for (const t of tasksPending) {
    try {
      const { error } = await supabase.from('tasks').upsert(
        {
          id: t.id,
          project_id: t.project_id,
          title: t.title,
          completed: t.completed,
          updated_at: t.updated_at,
        },
        { onConflict: 'id' }
      )
      if (!error) {
        await dbPutTask({ ...t, _synced_at: t.updated_at || t.created_at })
      }
    } catch (e) {
      console.warn('Sync push task failed:', t.id, e)
    }
  }

  // Pull: fetch from Supabase and merge into IndexedDB (last-write-wins by updated_at)
  const { data: remoteProjects, error: projectsError } = await supabase
    .from('projects')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (!projectsError && remoteProjects?.length) {
    const normalized = remoteProjects.map((p) => ({
      id: p.id,
      user_id: p.user_id,
      title: p.title,
      due_date: p.due_date,
      created_at: p.created_at || new Date().toISOString(),
      updated_at: p.updated_at || p.created_at || new Date().toISOString(),
    }))
    await dbPutProjects(normalized)
  }

  const remoteProjectIds = (remoteProjects || []).map((p) => p.id)
  if (remoteProjectIds.length > 0) {
    const { data: remoteTasks, error: tasksError } = await supabase
      .from('tasks')
      .select('*')
      .in('project_id', remoteProjectIds)
      .order('created_at', { ascending: false })

    if (!tasksError && remoteTasks?.length) {
      const normalized = remoteTasks.map((t) => ({
        id: t.id,
        project_id: t.project_id,
        title: t.title,
        completed: Boolean(t.completed),
        created_at: t.created_at || new Date().toISOString(),
        updated_at: t.updated_at || t.created_at || new Date().toISOString(),
      }))
      await dbPutTasks(normalized)
    }
  }
}
