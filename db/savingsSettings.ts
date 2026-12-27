import type { Db } from './types';
import { savingsSettings } from './schema';

export type SavingsSettings = Omit<typeof savingsSettings.$inferSelect, 'id'>;

const DEFAULTS: SavingsSettings = { cushionMonths: 3, remindDaysBefore: 3 };

export function readSavingsSettings(db: Db): SavingsSettings {
  const { cushionMonths, remindDaysBefore } = db.select().from(savingsSettings).all()[0] ?? DEFAULTS;
  return { cushionMonths, remindDaysBefore };
}

export function saveSavingsSettings(db: Db, change: Partial<SavingsSettings>): void {
  db.insert(savingsSettings)
    .values({ ...DEFAULTS, ...change })
    .onConflictDoUpdate({ target: savingsSettings.id, set: change })
    .run();
}
