let restoring = false;

/** True while a backup is being written into the live database. */
export function isRestoring(): boolean {
  return restoring;
}

/**
 * Runs a restore with background database work paused: interest catch-up checks isRestoring()
 * and skips, and a second restore is refused. That work is synchronous, so none of it can be
 * half-way through when a restore starts and there is nothing to wait for. The caller runs the
 * catch-up again once the restore has finished.
 */
export async function whileRestoring<T>(restore: () => Promise<T>): Promise<T> {
  if (restoring) throw new Error('A restore is already running');
  restoring = true;
  try {
    return await restore();
  } finally {
    restoring = false;
  }
}
