import { createDbBefore, createTestDb, upgrade } from './helpers/testDb';
import { accounts } from '../schema';
import { getGoals } from '../queries';
import { createGoal, createTransaction, deleteGoal, updateGoal } from '../writes';

const TODAY = '2026-12-28';

describe('savings goals', () => {
  async function setup() {
    const db = await createTestDb();
    const add = (name: string, openingBalance: number) => db.insert(accounts).values({ name, type: 'card', openingBalance }).returning().get().id;
    const [card, savings] = [add('Card', 5000), add('Savings', 400)];
    const goal = { name: 'Trip', targetAmount: 1000, targetDate: '2027-02-28', accountId: savings };
    return { db, card, savings, goal, id: await createGoal(db, goal) };
  }

  it('follows the balance of its account', async () => {
    const { db, card, savings } = await setup();
    expect(await getGoals(db, TODAY)).toMatchObject([{ name: 'Trip', accountName: 'Savings', plan: { covered: 400, monthly: 300 } }]);
    await createTransaction(db, { type: 'transfer', amount: 600, date: TODAY, accountId: card, toAccountId: savings }, TODAY);
    expect(await getGoals(db, TODAY)).toMatchObject([{ plan: { status: 'reached' } }]);
  });

  it('can be edited and deleted', async () => {
    const { db, goal, id } = await setup();
    await updateGoal(db, id, { ...goal, targetAmount: 2400 });
    expect(await getGoals(db, TODAY)).toMatchObject([{ plan: { monthly: 1000 } }]);
    await deleteGoal(db, id);
    expect(await getGoals(db, TODAY)).toEqual([]);
  });

  it('refuses a second goal on the account and an empty one', async () => {
    const { db, card, goal } = await setup();
    await expect(createGoal(db, { ...goal, name: 'Car' })).rejects.toThrow();
    await expect(createGoal(db, { ...goal, accountId: card, targetAmount: 0 })).rejects.toThrow();
  });

  it('comes to an existing database with its accounts in place', async () => {
    const db = await createDbBefore('0011_savings_goals');
    const { id: accountId } = db.insert(accounts).values({ name: 'Old', type: 'cash' }).returning().get();
    expect(await upgrade(db)).toEqual([]);
    await createGoal(db, { name: 'Trip', targetAmount: 1000, targetDate: '2027-02-28', accountId });
    expect(await getGoals(db, TODAY)).toMatchObject([{ accountName: 'Old' }]);
  });
});
