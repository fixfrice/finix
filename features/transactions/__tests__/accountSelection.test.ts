import { selectDefaultAccount } from '../accountSelection';

describe('selectDefaultAccount', () => {
  it('returns null when there are no accounts', () => {
    expect(selectDefaultAccount([])).toBeNull();
  });

  it('auto-selects a single cash account', () => {
    expect(selectDefaultAccount([{ id: 1, type: 'cash' }])).toBe(1);
  });

  it('auto-selects a single card account', () => {
    expect(selectDefaultAccount([{ id: 2, type: 'card' }])).toBe(2);
  });

  it('does not auto-select when there is one cash and one card account', () => {
    expect(
      selectDefaultAccount([
        { id: 1, type: 'cash' },
        { id: 2, type: 'card' },
      ])
    ).toBeNull();
  });

  it('ignores deposit accounts entirely -- one non-deposit plus any number of deposits still auto-selects', () => {
    expect(
      selectDefaultAccount([
        { id: 1, type: 'cash' },
        { id: 2, type: 'deposit' },
        { id: 3, type: 'deposit' },
      ])
    ).toBe(1);
  });

  it('returns null when there are only deposit accounts, however many', () => {
    expect(
      selectDefaultAccount([
        { id: 1, type: 'deposit' },
        { id: 2, type: 'deposit' },
      ])
    ).toBeNull();
  });

  it('returns null with three or more non-deposit accounts', () => {
    expect(
      selectDefaultAccount([
        { id: 1, type: 'cash' },
        { id: 2, type: 'card' },
        { id: 3, type: 'card' },
      ])
    ).toBeNull();
  });
});
