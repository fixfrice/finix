import { readFileSync } from 'fs';
import path from 'path';
import vm from 'vm';
import { MIN_KEY_LENGTH, scriptWithKey } from '../script';

const source = readFileSync(path.join(__dirname, '../../../google-sheets/Code.gs'), 'utf8');

describe('scriptWithKey', () => {
  it.each(['0123456789abcdef', `quote's "$&" \\ back`])('puts the key %s into the script unchanged', (key) => {
    const script = scriptWithKey(source, key);
    expect(script).not.toContain('ВСТАВЬТЕ_КЛЮЧ');
    expect(vm.runInNewContext(`${script}; KEY`)).toBe(key);
  });

  it('agrees with the script on the shortest key', () => {
    expect(source).toContain(`KEY.length < ${MIN_KEY_LENGTH}`);
  });
});
