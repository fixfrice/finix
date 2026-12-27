import { categoryFor, initialChoice, NO_CATEGORY, pickCategory } from '../categoryChoice';

const FOOD = 10;
const SALARY = 20;

describe('category choice', () => {
  it('starts from the category of the transaction', () => {
    const choice = initialChoice({ type: 'expense', categoryId: FOOD }, 'expense');
    expect(categoryFor(choice, 'expense')).toBe(FOOD);
  });

  it('does not carry the category over to the other type and restores it on the way back', () => {
    const choice = initialChoice({ type: 'expense', categoryId: FOOD }, 'expense');
    expect(categoryFor(choice, 'income')).toBeNull();
    const picked = pickCategory(choice, 'income', SALARY);
    expect(categoryFor(picked, 'income')).toBe(SALARY);
    expect(categoryFor(picked, 'expense')).toBe(FOOD);
  });

  it('opens a transaction holding a category of the other type with none picked', () => {
    const choice = initialChoice({ type: 'income', categoryId: FOOD }, 'expense');
    expect(categoryFor(choice, 'income')).toBeNull();
    expect(categoryFor(choice, 'expense')).toBe(FOOD);
  });

  it('has no category for a transfer', () => {
    expect(initialChoice({ type: 'transfer', categoryId: null }, null)).toEqual(NO_CATEGORY);
    expect(pickCategory(NO_CATEGORY, 'transfer', FOOD)).toEqual(NO_CATEGORY);
    expect(categoryFor({ income: SALARY, expense: FOOD }, 'transfer')).toBeNull();
  });
});
