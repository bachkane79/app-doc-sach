import { getContext } from "@netlify/server";
const pending = new Set<Promise<unknown>>();
export function trackBackgroundTask(task: Promise<unknown>): void {
  pending.add(task);
  void task.finally(() => pending.delete(task)).catch(() => {});
  try { getContext().waitUntil(task); } catch { /* Standalone Node has no Netlify request context. */ }
}
export async function drainBackgroundTasks(): Promise<void> { await Promise.allSettled([...pending]); }
