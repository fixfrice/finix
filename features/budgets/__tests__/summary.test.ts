import { limitState, summarizeBudget } from '../summary';

describe('summarizeBudget', () => {
  it('counts what is left only over categories with a limit', () => {
    const food = { id: 'food', planned: 10_000, actual: 4_000 };
    const taxi = { id: 'taxi', planned: 5_000, actual: 6_000 };
    const gifts = { id: 'gifts', planned: 0, actual: 700 };
    const clothes = { id: 'clothes', planned: 0, actual: 900 };
    expect(summarizeBudget([food, gifts, taxi, clothes])).toEqual({
      limited: [taxi, food],
      unlimited: [clothes, gifts],
      planned: 15_000,
      spent: 10_000,
      spentWithoutLimit: 1_600,
    });
  });

  it('is empty without categories', () => {
    expect(summarizeBudget([])).toEqual({ limited: [], unlimited: [], planned: 0, spent: 0, spentWithoutLimit: 0 });
  });
});

describe('limitState', () => {
  it.each([
    [0, 1_000, 'ok'],
    [799, 1_000, 'ok'],
    [800, 1_000, 'near'],
    [1_000, 1_000, 'near'],
    [1_001, 1_000, 'over'],
  ])('%i of %i is %s', (spent, planned, state) => {
    expect(limitState(spent, planned)).toBe(state);
  });
});
