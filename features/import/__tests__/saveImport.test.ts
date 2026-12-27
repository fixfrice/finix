import { eq } from 'drizzle-orm';
import { createTestDb } from '../../../db/__tests__/helpers/testDb';
import {
  accountBalances,
  accounts,
  categories,
  importBatches,
  merchantRules,
  recurringExpenses,
  recurringPayments,
  transactions,
} from '../../../db/schema';
import { getBalanceOn, getImportContext, getObligations, getPlanVsActual } from '../../../db/queries';
import {
  createRecurring,
  createTransaction,
  deleteCategory,
  InsufficientFundsError,
  payRecurring,
  saveImport,
  undoImport,
} from '../../../db/writes';
import { parseKaspiStatement } from '../kaspi/parseStatement';
import { assign, planImport, reviewImport, toSaveInput, updateRow, type ImportPlan } from '../plan';
import { CLOSING, LINES, OPENING, statementPages } from './helpers/statement';

const TODAY = '2026-03-21';
const BLOCKED = 1_200_00;

async function setup() {
  const db = await createTestDb();
  const [card, deposit, business, housing] = db
    .insert(accounts)
    .values([
      { name: 'Card', type: 'card', openingBalance: OPENING },
      { name: 'Deposit', type: 'deposit', openingBalance: 500_000_00 },
      { name: 'Business', type: 'card' },
      { name: 'Housing savings', type: 'card' },
    ])
    .returning()
    .all();
  const [shopping, home, gifts] = db
    .insert(categories)
    .values([
      { name: 'Shopping', type: 'expense' },
      { name: 'Home', type: 'expense' },
      { name: 'Gifts', type: 'income' },
    ])
    .returning()
    .all();

  const open = async (lines = LINES, accountId = card.id) => {
    const statement = parseKaspiStatement(statementPages(lines));
    const context = await getImportContext(db, accountId, statement.period);
    return { statement, context, plan: planImport(statement.rows, accountId, context) };
  };

  /** Files everything the way a user would. */
  const file = (plan: ImportPlan): ImportPlan =>
    plan.rows.reduce((p, r) => {
      if (p.rows[r.index].choice) return p;
      const own = { 'с kaspi депозита': deposit, 'на kaspi депозит': deposit, 'со счета самозанятого': business }[r.key];
      const account = own ?? (r.key.startsWith('отбасы') ? housing : null);
      if (account) return assign(p, r.index, { type: 'transfer', accountId: account.id }, true);
      if (r.direction === 'in') return assign(p, r.index, { type: 'income', categoryId: gifts.id }, true);
      return assign(p, r.index, { type: 'expense', categoryId: r.key === 'аренда тест' ? home.id : shopping.id }, true);
    }, plan);

  const run = async (lines = LINES, change = (p: ImportPlan) => p) => {
    const { statement, context, plan } = await open(lines);
    const filed = change(file(plan));
    const input = toSaveInput(reviewImport(filed, context.unpaid), filed.learned, {
      accountId: card.id,
      fileName: 'test.pdf',
      period: statement.period,
    });
    return { input, batchId: await saveImport(db, input, TODAY) };
  };

  const all = () => db.select().from(transactions).all();
  const balances = () => new Map(db.select().from(accountBalances).all().map((b) => [b.accountId, b.balance]));
  return { db, card, deposit, business, housing, shopping, home, open, run, all, balances };
}

describe('saveImport', () => {
  it('brings the card to the statement balance, except blocked amounts', async () => {
    const { db, card, run, all } = await setup();
    await run();
    expect(all()).toHaveLength(LINES.length - 1);
    expect(all().every((t) => t.source === 'import' && t.importHash)).toBe(true);
    expect(await getBalanceOn(db, card.id, '2026-03-20')).toBe(CLOSING + BLOCKED);
  });

  it('keeps the details as the note, but never a person’s name', async () => {
    const { run, all } = await setup();
    await run();
    const notes = all().map((t) => t.note);
    expect(notes.filter((n) => n == null)).toHaveLength(2);
    expect(notes.some((n) => n?.includes('Вымысел'))).toBe(false);
    expect(notes).toContain('PINDUODUO.com · - 7,99 USD');
  });

  it('turns own accounts into transfers, whichever way the money goes', async () => {
    const { deposit, business, housing, run, balances } = await setup();
    await run();
    expect(balances().get(deposit.id)).toBe(500_000_00 + 60_000_00);
    expect(balances().get(business.id)).toBe(-300_000_00);
    expect(balances().get(housing.id)).toBe(20_000_00);
  });

  it('a refund and an exchange difference lower the spending of the category', async () => {
    const { db, shopping, run } = await setup();
    await run();
    const actual = (await getPlanVsActual(db, '2026-03')).find((r) => r.categoryId === shopping.id)?.actual;
    // PinDuoDuo − difference + two rides + shop − refund + transfer to a person + cash.
    expect(actual).toBe(3_990_50 - 12_30 + 250_00 * 2 + 4_500_00 - 1_500_00 + 7_000_00 + 10_000_00);
  });

  it('finds nothing new in the same statement', async () => {
    const { run, all, open } = await setup();
    await run();
    const before = all().length;
    const { plan, context } = await open();
    const groups = reviewImport(plan, context.unpaid).map((r) => r.group);
    expect(groups.filter((g) => g !== 'duplicate')).toEqual(['blocked']);
    await run();
    expect(all()).toHaveLength(before);
  });

  it('takes only the new rows of an overlapping statement and files them by the saved rules', async () => {
    const { run, open } = await setup();
    await run(LINES.slice(5));
    const sameShopLater = { ...LINES[12], date: '20.03.26' };
    const { plan, context } = await open([sameShopLater, ...LINES]);
    const reviewed = reviewImport(plan, context.unpaid);
    expect(reviewed[0]).toMatchObject({ willSave: true, group: 'new' });
    // Merchants the first statement did not have are asked about; its own rows are all known.
    expect(reviewed.slice(1, 6).map((r) => r.group)).toEqual(['blocked', ...Array(4).fill('uncategorized')]);
    expect(reviewed.slice(6).every((r) => r.group === 'duplicate')).toBe(true);
  });

  it('a deleted category takes its rules along', async () => {
    const { db } = await setup();
    const [unused] = db.insert(categories).values({ name: 'Unused', type: 'expense' }).returning().all();
    db.insert(merchantRules).values({ merchantKey: 'x', direction: 'out', type: 'expense', categoryId: unused.id }).run();
    await deleteCategory(db, unused.id);
    expect(db.select().from(merchantRules).all()).toHaveLength(0);
  });

  it('writes nothing when a deposit cannot bear the statement', async () => {
    const { db, deposit, run, all } = await setup();
    db.update(accounts).set({ openingBalance: 0 }).where(eq(accounts.id, deposit.id)).run();
    await expect(run(LINES.filter((l) => l.details !== 'На Kaspi Депозит'))).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(all()).toHaveLength(0);
    expect(db.select().from(importBatches).all()).toHaveLength(0);
    expect(db.select().from(merchantRules).all()).toHaveLength(0);
  });
});

describe('transactions entered by hand', () => {
  it('an expense and a transfer are recognised, not doubled, also the next time', async () => {
    const { db, card, deposit, shopping, run, all, open } = await setup();
    await createTransaction(db, { date: '2026-03-09', amount: 4_500_00, type: 'expense', accountId: card.id, categoryId: shopping.id }, TODAY);
    await createTransaction(db, { date: '2026-03-16', amount: 100_000_00, type: 'transfer', accountId: card.id, toAccountId: deposit.id }, TODAY);
    const { input } = await run();
    expect(input.recognized).toHaveLength(2);
    expect(all()).toHaveLength(LINES.length - 1);
    expect(await getBalanceOn(db, card.id, '2026-03-20')).toBe(CLOSING + BLOCKED);

    const again = await open();
    expect(reviewImport(again.plan, []).filter((r) => r.group === 'entered')).toEqual([]);
  });

  it('a transfer from another account’s statement is recognised without moving its mark', async () => {
    const { db, business, run, all, open } = await setup();
    const { batchId } = await run();
    const mirror = [{ date: '15.03.26', amount: '- 300 000,00 ₸', operation: 'Перевод на свой|счет', details: 'На Kaspi Gold' }];
    const { plan, context, statement } = await open(mirror, business.id);
    const reviewed = reviewImport(plan, context.unpaid);
    expect(reviewed[0].group).toBe('entered');
    await saveImport(db, toSaveInput(reviewed, new Map(), { accountId: business.id, fileName: 'b', period: statement.period }), TODAY);
    const transfer = all().find((t) => t.id === reviewed[0].known!.transactionId);
    expect(transfer?.importBatchId).toBe(batchId);
  });
});

describe('obligations', () => {
  async function withRent(amount: number) {
    const s = await setup();
    const id = await createRecurring(s.db, { name: 'Rent', amount, dayOfMonth: 5, accountId: s.card.id, categoryId: s.home.id });
    s.db.update(recurringExpenses).set({ createdAt: '2026-02-10 12:00:00' }).run();
    return { ...s, id, paid: async () => (await getObligations(s.db, '2026-03'))[0].paidAmount };
  }

  it('an unpaid one is marked paid by the imported expense', async () => {
    const { run, paid, db } = await withRent(145_000_00);
    await run();
    expect(await paid()).toBe(150_000_00);
    expect(db.select().from(recurringPayments).all()).toHaveLength(1);
  });

  it('one already paid in Fnix is not doubled', async () => {
    const { db, id, run, all, home } = await withRent(150_000_00);
    await payRecurring(db, id, '2026-03', '2026-03-05');
    await run();
    expect(all().filter((t) => t.categoryId === home.id)).toHaveLength(1);
  });

  it('a declined suggestion leaves the month unpaid', async () => {
    const { run, paid } = await withRent(150_000_00);
    await run(LINES, (p) => updateRow(p, p.rows.find((r) => r.key === 'аренда тест')!.index, { obligationDeclined: true }));
    expect(await paid()).toBeNull();
  });
});

describe('undoImport', () => {
  it('removes exactly what the import created', async () => {
    const { db, card, shopping, run, all, balances, open } = await setup();
    await createTransaction(db, { date: '2026-03-10', amount: 4_500_00, type: 'expense', accountId: card.id, categoryId: shopping.id }, TODAY);
    await createTransaction(db, { date: '2026-03-01', amount: 77, type: 'expense', accountId: card.id, categoryId: shopping.id }, TODAY);
    const before = { rows: all(), balances: balances() };
    const { batchId } = await run();
    await undoImport(db, batchId, TODAY);
    expect(all()).toEqual(before.rows);
    expect(balances()).toEqual(before.balances);
    expect(db.select().from(importBatches).all()).toHaveLength(0);

    // The rules stay, so importing again asks about nothing.
    const { plan, context } = await open();
    expect(reviewImport(plan, context.unpaid).filter((r) => r.group === 'uncategorized')).toEqual([]);
  });

  it('leaves another import alone', async () => {
    const { db, run, all } = await setup();
    const first = await run(LINES.slice(8));
    const second = await run();
    const total = all().length;
    await undoImport(db, second.batchId, TODAY);
    expect(all()).toHaveLength(total - second.input.rows.length);
    expect(all().every((t) => t.importBatchId === first.batchId)).toBe(true);
  });
});
