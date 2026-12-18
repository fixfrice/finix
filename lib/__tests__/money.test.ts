import { formatMoney, formatRate, toBasisPoints, toMinorUnits, toMajorUnits } from '../money';

// Intl's ru-KZ currency format uses U+00A0 (non-breaking space) as both the thousands
// separator and before the currency symbol -- not a regular space. Spelled out explicitly
// here so it isn't an invisible, easy-to-corrupt character sitting in the source.
const NBSP = ' ';

describe('formatMoney', () => {
  it('formats a positive amount in tenge', () => {
    expect(formatMoney(150050)).toBe(`1${NBSP}500,50${NBSP}₸`);
  });

  it('formats zero', () => {
    expect(formatMoney(0)).toBe(`0,00${NBSP}₸`);
  });

  it('formats a negative amount with a minus sign', () => {
    expect(formatMoney(-50000)).toBe(`-500,00${NBSP}₸`);
  });

  it('shows an explicit plus sign when signDisplay is "always"', () => {
    expect(formatMoney(150050, { signDisplay: 'always' })).toBe(`+1${NBSP}500,50${NBSP}₸`);
  });
});

describe('toMinorUnits', () => {
  it('parses a comma-decimal Russian-locale string', () => {
    expect(toMinorUnits('1500,50')).toBe(150050);
  });

  it('parses a period-decimal string', () => {
    expect(toMinorUnits('1500.50')).toBe(150050);
  });

  it('parses a plain integer string', () => {
    expect(toMinorUnits('1500')).toBe(150000);
  });

  it('strips space thousands separators', () => {
    expect(toMinorUnits('1 500,50')).toBe(150050);
  });

  it('handles a negative input', () => {
    expect(toMinorUnits('-100,00')).toBe(-10000);
  });

  it('rounds instead of truncating to avoid float drift', () => {
    expect(toMinorUnits('19,995')).toBe(2000);
  });

  it('throws on an unparseable string', () => {
    expect(() => toMinorUnits('не число')).toThrow('Invalid amount');
  });

  it('throws on an empty string', () => {
    expect(() => toMinorUnits('')).toThrow('Invalid amount');
  });
});

describe('toMajorUnits', () => {
  it('divides minor units down to major units', () => {
    expect(toMajorUnits(150050)).toBe(1500.5);
  });

  it('handles zero', () => {
    expect(toMajorUnits(0)).toBe(0);
  });
});

describe('toBasisPoints', () => {
  it('parses a percentage into integer basis points', () => {
    expect(toBasisPoints('15')).toBe(1500);
    expect(toBasisPoints('15,5')).toBe(1550);
    expect(toBasisPoints(' 0.25 ')).toBe(25);
    expect(toBasisPoints('0,1')).toBe(10);
    expect(toBasisPoints('100')).toBe(10_000);
  });

  it('takes digits with at most one separator and two decimals, nothing else', () => {
    for (const input of ['', 'много', '15abc', '1e3', '-5', '+5', '15,555', '15,5,5', '15.5,5', ',5', '15,', '1 5', 'Infinity']) {
      expect(() => toBasisPoints(input)).toThrow('Invalid rate');
    }
  });
});

describe('formatRate', () => {
  it('shows basis points as a percentage', () => {
    expect(formatRate(1550)).toBe(`15,5${NBSP}%`);
    expect(formatRate(1500)).toBe(`15${NBSP}%`);
  });
});
