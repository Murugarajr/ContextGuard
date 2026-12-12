import { describe, expect, it, vi } from 'vitest';

vi.mock('@forge/llm', () => ({ chat: vi.fn(), ForgeLlmError: class extends Error {} }));
vi.mock('@forge/api', () => ({
  default: { asUser: vi.fn(), asApp: vi.fn() },
  getAppContext: vi.fn(),
  route: vi.fn(),
}));

const { createConnectionStub } = await import('../../src/backend/rovo/connectionStub');

const context = { principal: { accountId: 'user-1' } };
const payload = { context: { cloudId: 'cloud-1', jira: { projectKey: 'SECRETKEY' } } };

function setup(read: () => Promise<unknown>, isEnabled = true) {
  const log = vi.fn();
  const readAsUser = vi.fn(read) as never;
  const run = createConnectionStub({
    isEnabled: () => isEnabled,
    remainingMs: () => 54900,
    readAsUser,
    log,
  });
  return { run, log, readAsUser: readAsUser as ReturnType<typeof vi.fn> };
}
const good = async () => ({ status: 200, callerAccountId: 'user-1', anyProject: true });

describe('Rovo connection stub', () => {
  it('reports a successful read as the invoking user with codes and timings only', async () => {
    const { run, log } = setup(good);
    const result = await run(payload, context);
    expect(result.state).toBe('ok');
    const line = log.mock.calls[0]![0] as string;
    expect(JSON.parse(line)).toMatchObject({
      event: 'rovo_stub',
      read: 'ok',
      status: 200,
      caller: 'match',
      accountId: true,
      cloudIdInPayload: true,
      jiraContext: true,
      limitMs: 54900,
    });
    expect(line + JSON.stringify(result)).not.toMatch(/user-1|cloud-1|SECRETKEY/);
  });

  it('reads and logs nothing outside development', async () => {
    const { run, log, readAsUser } = setup(good, false);
    expect((await run(payload, context)).state).toBe('not-enabled');
    expect(readAsUser).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('fails when Jira answers as someone else', async () => {
    const { run } = setup(async () => ({
      status: 200,
      callerAccountId: 'other',
      anyProject: true,
    }));
    expect((await run(payload, context)).state).toBe('wrong-user');
  });

  it.each([
    ['the same user, percent-encoded', '712020%3Aaaaa-1', 'ok', 'match'],
    ['another user, percent-encoded', '712020%3Abbbb-2', 'wrong-user', 'mismatch'],
    ['a malformed encoding', '712020%ZZaaaa-1', 'wrong-user', 'mismatch'],
  ])('compares the decoded caller header: %s', async (_name, callerAccountId, read, caller) => {
    const { run, log } = setup(async () => ({ status: 200, callerAccountId, anyProject: true }));
    const result = await run(payload, { principal: { accountId: '712020:aaaa-1' } });
    expect(result.state).toBe(read);
    const line = log.mock.calls[0]![0] as string;
    expect(JSON.parse(line)).toMatchObject({ read, status: 200, caller });
    expect(line + JSON.stringify(result)).not.toContain('712020');
  });

  it('is inconclusive when no project is visible', async () => {
    const { run } = setup(async () => ({
      status: 200,
      callerAccountId: null,
      anyProject: false,
    }));
    expect((await run(payload, context)).state).toBe('no-visible-projects');
  });

  it('logs a consent error as a code and rethrows it so Forge can prompt', async () => {
    const error = Object.assign(new Error('private detail'), { name: 'NEEDS_AUTHENTICATION_ERR' });
    const { run, log } = setup(() => Promise.reject(error));
    await expect(run(payload, context)).rejects.toBe(error);
    expect(log.mock.calls[0]![0]).toContain('"read":"needs-consent"');
    expect(log.mock.calls[0]![0]).not.toContain('private detail');
  });

  it('hides other errors and survives missing payload and context', async () => {
    const { run, log } = setup(() => Promise.reject(new Error('private detail')));
    const result = await run(undefined, undefined);
    expect(result.state).toBe('failed');
    expect(log.mock.calls[0]![0] + JSON.stringify(result)).not.toContain('private detail');
    expect(JSON.parse(log.mock.calls[0]![0] as string)).toMatchObject({
      accountId: false,
      cloudIdInPayload: false,
    });
  });
});
