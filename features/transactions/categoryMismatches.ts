import { getDb } from '../../db/client';
import { getCategoryMismatches } from '../../db/queries';
import { isRestoring } from '../../db/restoreGate';
import { useIntegrityStore } from '../../shared/store/useIntegrityStore';

export async function refreshCategoryMismatches(): Promise<void> {
  if (isRestoring()) return;
  try {
    useIntegrityStore.getState().setCategoryMismatches(await getCategoryMismatches(getDb()));
  } catch (e) {
    console.warn('[integrity] category check failed', e);
  }
}
