import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../db/index.js', () => ({ default: {} }));

async function start(hours) {
  vi.resetModules();
  if (hours === undefined) delete process.env.BACKUP_INTERVAL_HOURS;
  else process.env.BACKUP_INTERVAL_HOURS = hours;
  const { startBackupScheduler } = await import('../backup.js');
  vi.useFakeTimers();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  startBackupScheduler();
  return vi.getTimerCount();
}

afterEach(() => {
  delete process.env.BACKUP_INTERVAL_HOURS;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('backup scheduler', () => {
  it('does not schedule anything when the interval is 0', async () => {
    expect(await start('0')).toBe(0);
  });

  it.each([undefined, '', 'daily', '596'])('schedules for %s', async (hours) => {
    expect(await start(hours)).toBe(1);
  });

  it('refuses an interval too long for a timer', async () => {
    await expect(start('720')).rejects.toThrow('BACKUP_INTERVAL_HOURS');
  });
});
