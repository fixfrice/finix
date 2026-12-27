import { createTestDb } from './helpers/testDb';
import { accounts } from '../schema';
import { getCushion, getDepositYields } from '../queries';
import { effectiveRate } from '../../features/deposits/yield';
import { readSavingsSettings, saveSavingsSettings } from '../savingsSettings';
import { createCategory, createDeposit, createRecurring, setDepositRate, updateAccount, updateRecurring, type NewDepositInput } from '../writes';

const TODAY = '2026-03-11';
const terms: Omit<NewDepositInput, 'name'> = {
  openedAt: '2026-03-01',
  capitalization: 'monthly',
  accrualDay: 1,
  canWithdraw: true,
  annualRateBps: 1300,
};

async function setup() {
  const db = await createTestDb();
  const add = (name: string, type: 'card' | 'cash', openingBalance: number) =>
    db.insert(accounts).values({ name, type, openingBalance }).returning().get().id;
  const card = add('Card', 'card', 100_000);
  add('Debt', 'card', -10_000);
  const { id: categoryId } = await createCategory(db, { name: 'Rent', type: 'expense' });
  const rent = { name: 'Rent', amount: 20_000, dayOfMonth: 5, accountId: card, categoryId };
  return { db, card, rent };
}

describe('getCushion', () => {
  it('has no plan until there is a mandatory expense, then follows every template', async () => {
    const { db, rent } = await setup();
    expect((await getCushion(db, TODAY)).plan).toBeNull();

    await createRecurring(db, rent);
    expect((await getCushion(db, TODAY)).plan).toEqual({ target: 60_000, covered: 60_000, surplus: 30_000 });
    const second = await createRecurring(db, { ...rent, amount: 20_000 });
    expect((await getCushion(db, TODAY)).plan).toEqual({ target: 120_000, covered: 90_000, surplus: 0 });
    await updateRecurring(db, second, { isArchived: true });
    expect((await getCushion(db, TODAY)).plan?.target).toBe(60_000);
  });

  it('counts free deposits, and offers those that hold money, the best rate first', async () => {
    const { db, card, rent } = await setup();
    await createRecurring(db, rent);
    const from = (amount: number) => ({ amount, fromAccountId: card });
    await createDeposit(db, { ...terms, name: 'Free', initial: from(30_000) }, TODAY);
    const saver = { ...terms, termMonths: 3, autoRenew: true, forfeitsInterest: true };
    const low = await createDeposit(db, { ...saver, name: 'Low', annualRateBps: 1500, initial: from(20_000) }, TODAY);
    const high = await createDeposit(db, { ...saver, name: 'High', annualRateBps: 1667 }, TODAY);

    const cushion = await getCushion(db, TODAY);
    expect(cushion.plan?.surplus).toBe(10_000); // 50 000 card − 10 000 debt + 30 000 free − 60 000
    expect(cushion.savers.map((s) => s.accountId)).toEqual([high, low]);
    expect(cushion.source).toEqual({ accountId: card, available: 50_000 });
  });
});

describe('getDepositYields', () => {
  it('compares live deposits at the rate in force today, leaving out ended ones', async () => {
    const { db } = await setup();
    const id = await createDeposit(db, { ...terms, name: 'Now' }, TODAY);
    await setDepositRate(db, id, '2026-03-10', 1000, TODAY);
    await setDepositRate(db, id, '2026-03-12', 2000, TODAY);
    await createDeposit(db, { ...terms, name: 'Ended', maturesAt: TODAY }, TODAY);
    const archived = await createDeposit(db, { ...terms, name: 'Archived' }, TODAY);
    await updateAccount(db, archived, { isArchived: true }, TODAY);

    expect(await getDepositYields(db, 100_000_000, TODAY)).toMatchObject([
      { accountId: id, annualRateBps: 1000, effectiveBps: effectiveRate(1000, 'monthly', 360) },
    ]);
  });
});

describe('savings settings', () => {
  it('are the defaults until changed, one at a time', async () => {
    const { db } = await setup();
    expect(readSavingsSettings(db)).toEqual({ cushionMonths: 3, remindDaysBefore: 3 });
    saveSavingsSettings(db, { cushionMonths: 6 });
    saveSavingsSettings(db, { remindDaysBefore: 0 });
    expect(readSavingsSettings(db)).toEqual({ cushionMonths: 6, remindDaysBefore: 0 });
    expect((await getCushion(db, TODAY)).months).toBe(6);
  });
});
