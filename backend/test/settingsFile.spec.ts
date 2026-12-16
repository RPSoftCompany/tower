import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { settingsFileWarning } from '../src/helpers/settingsFile';

describe('Permissions of the settings file', () => {
  let dir: string;
  let file: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'tower-settings-'));
    file = join(dir, 'settings');
    writeFileSync(file, 'TOWER_MASTER_KEY=fict-key-Wq72', { mode: 0o600 });
  });

  afterAll(() => {
    rmSync(dir, { recursive: true });
  });

  it.each([
    [0o600, false],
    [0o400, false],
    [0o640, true],
    [0o604, true],
    [0o644, true],
  ])('%o: warns %s', (mode, warns) => {
    chmodSync(file, mode);
    const warning = settingsFileWarning(file, 'development', 'linux');
    expect(!!warning).toBe(warns);
    expect(`${warning}`).not.toContain('fict-key');
  });

  it('are not checked in production, on Windows, or without the file', () => {
    chmodSync(file, 0o644);
    expect(settingsFileWarning(file, 'production', 'linux')).toBeUndefined();
    expect(settingsFileWarning(file, 'development', 'win32')).toBeUndefined();
    expect(
      settingsFileWarning(join(dir, 'none'), 'development', 'linux'),
    ).toBeUndefined();
  });
});
