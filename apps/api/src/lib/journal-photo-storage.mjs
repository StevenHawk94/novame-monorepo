export const journalBucket = 'adventure-journal'

export async function cleanJournalPhotos(db, id = null) {
  const { data: paths, error } = await db.rpc('journal_collect_photos', {p_only:id})
  if (error) throw error
  if (!paths?.length) return
  const removed = await db.storage.from(journalBucket).remove(paths)
  if (removed.error) throw removed.error
  const finished = await db.rpc('journal_finish_cleanup', {p_paths:paths})
  if (finished.error) throw finished.error
}
