import { appendKeypadInput, groupDigits } from '../numericKeypadInput';

describe('appendKeypadInput', () => {
  it('appends a digit to an empty string', () => {
    expect(appendKeypadInput('', '5')).toBe('5');
  });

  it('appends a digit to an existing value', () => {
    expect(appendKeypadInput('5', '0')).toBe('50');
  });

  it('replaces a lone leading zero instead of producing "03"', () => {
    expect(appendKeypadInput('0', '3')).toBe('3');
  });

  it('inserts "0," when comma is pressed on an empty value', () => {
    expect(appendKeypadInput('', ',')).toBe('0,');
  });

  it('appends comma after an existing value', () => {
    expect(appendKeypadInput('5', ',')).toBe('5,');
  });

  it('ignores a second comma press', () => {
    expect(appendKeypadInput('5,', ',')).toBe('5,');
    expect(appendKeypadInput('5,20', ',')).toBe('5,20');
  });

  it('allows up to 2 digits after the decimal separator', () => {
    expect(appendKeypadInput('5,0', '5')).toBe('5,05');
  });

  it('blocks a 3rd decimal digit', () => {
    expect(appendKeypadInput('5,05', '9')).toBe('5,05');
  });

  it('backspaces the last character', () => {
    expect(appendKeypadInput('120', '⌫')).toBe('12');
  });

  it('backspacing an empty string stays empty', () => {
    expect(appendKeypadInput('', '⌫')).toBe('');
  });

  it('backspace removes the comma itself when it is the last character', () => {
    expect(appendKeypadInput('5,', '⌫')).toBe('5');
  });
});

describe('groupDigits', () => {
  it.each([
    ['', ''],
    ['500', '500'],
    ['2500', '2\u00a0500'],
    ['1234567,05', '1\u00a0234\u00a0567,05'],
    ['1000,', '1\u00a0000,'],
  ])('groups %p', (text, grouped) => {
    expect(groupDigits(text)).toBe(grouped);
  });
});
