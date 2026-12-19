import { getDb } from '../../db/client';
import { isRestoring } from '../../db/restoreGate';
import { accrueDeposits, depositViolations } from '../../db/interest';
import { currentDate } from '../../shared/store/monthUtils';
import { useIntegrityStore } from '../../shared/store/useIntegrityStore';

/**
 * Catches interest up to today outside any write (app start, coming back to the app, after a
 * restore). Nothing is refused here, so deposits it leaves below their limits go to Settings.
 * A failure is only logged: the next run or write retries. Skipped while a restore is running.
 */
export function catchUpInterest(): void {
  if (isRestoring()) return;
  const db = getDb();
  const today = currentDate();
  try {
    accrueDeposits(db, today);
  } catch (e) {
    console.warn('[interest] accrual failed', e);
  }
  refreshDepositViolations();
}

export function refreshDepositViolations(): void {
  if (isRestoring()) return;
  try {
    useIntegrityStore.getState().setDepositViolations(depositViolations(getDb(), currentDate()));
  } catch (e) {
    console.warn('[interest] deposit check failed', e);
  }
}
