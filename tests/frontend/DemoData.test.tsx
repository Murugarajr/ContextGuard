// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke, router } from '@forge/bridge';
import App from '../../src/frontend/App';
import type { DemoCheck, DemoResult } from '../../src/shared/types/demo';

vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
  router: { open: vi.fn().mockResolvedValue(undefined) },
  view: { getContext: vi.fn().mockResolvedValue({ siteUrl: 'https://example.atlassian.net' }) },
}));

const ready: DemoCheck = {
  state: 'ready',
  project: { key: 'PAY', name: 'Atlas Payments' },
  issueType: 'Task',
  spaces: [{ id: '77', name: 'Payments space' }],
  moreSpaces: false,
  confluence: 'available',
};
const created: DemoResult = {
  state: 'created',
  releaseId: '42',
  withPage: true,
  items: [
    { kind: 'page', label: 'Demo page', url: '/wiki/pages/viewpage.action?pageId=9' },
    { kind: 'release', label: 'Demo release', url: '/projects/PAY/versions/42' },
  ],
};
const release = {
  kind: 'version',
  id: '42',
  title: 'ContextGuard Demo v1.0',
  status: 'Unreleased',
};

let check: DemoCheck;
let result: DemoResult | Error;
let releases: unknown[];
beforeEach(() => {
  check = ready;
  result = created;
  releases = [];
  vi.clearAllMocks();
  vi.mocked(invoke).mockImplementation(async (name) => {
    if (name === 'listReleases') return { ok: true, data: { releases } };
    if (name === 'checkDemoData') return { ok: true, data: check };
    if (name === 'createDemoData') {
      if (result instanceof Error) throw result;
      if (result.state === 'created') releases = [release];
      return { ok: true, data: result };
    }
    return { ok: false, error: { code: 'UPSTREAM_ERROR', message: 'Not mocked.' } };
  });
});
afterEach(cleanup);

const calls = (name: string) => vi.mocked(invoke).mock.calls.filter(([item]) => item === name);
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
async function start() {
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Set up demo data' }));
}

describe('demo data panel', () => {
  it('asks Jira nothing about demo data until the user starts', async () => {
    render(<App />);
    await screen.findByRole('button', { name: 'Set up demo data' });
    expect(calls('checkDemoData')).toHaveLength(0);
  });

  it('lists every item and waits for a space and a confirmation', async () => {
    await start();
    const list = await screen.findByRole('list', { name: 'Items to create' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(8);
    expect(list.textContent).toContain('Release blocker (−25)');
    expect(button('Create demo data').disabled).toBe(true);
    await userEvent.selectOptions(screen.getByRole('combobox'), '77');
    expect(calls('createDemoData')).toHaveLength(0);
    await userEvent.click(button('Create demo data'));
    expect(calls('createDemoData')).toEqual([
      ['createDemoData', { confirmed: true, spaceId: '77' }],
    ]);
  });

  it('creates nothing when cancelled', async () => {
    await start();
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('list', { name: 'Items to create' })).toBeNull();
    expect(calls('createDemoData')).toHaveLength(0);
  });

  it('opens the new release and keeps the item list, with working links', async () => {
    await start();
    await userEvent.selectOptions(await screen.findByRole('combobox'), '77');
    await userEvent.click(button('Create demo data'));
    expect(await screen.findByRole('heading', { name: 'ContextGuard Demo v1.0' })).toBeTruthy();
    const panel = screen.getByRole('region', { name: 'Demo data created' });
    expect(panel.textContent).toContain('35 / 100');
    expect(panel.textContent).toContain('labels = contextguard-demo');
    await userEvent.click(within(panel).getByRole('button', { name: 'Demo page' }));
    expect(router.open).toHaveBeenCalledWith('/wiki/pages/viewpage.action?pageId=9');
    expect(screen.queryByRole('button', { name: 'Set up demo data' })).toBeNull();
  });

  it('continues without a page, by choice or without Confluence', async () => {
    result = { ...created, withPage: false } as DemoResult;
    await start();
    await userEvent.selectOptions(await screen.findByRole('combobox'), 'none');
    const list = screen.getByRole('list', { name: 'Items to create' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(7);
    cleanup();

    check = { ...ready, spaces: [], confluence: 'not-connected' } as DemoCheck;
    releases = [];
    await start();
    expect(await screen.findByText(/isn’t installed in Confluence/)).toBeTruthy();
    await userEvent.click(button('Create demo data'));
    expect(calls('createDemoData').at(-1)).toEqual(['createDemoData', { confirmed: true }]);
    expect(
      (await screen.findByRole('region', { name: 'Demo data created' })).textContent,
    ).toContain('50 / 100');
  });

  it('explains how to add Releases when the project does not use them', async () => {
    check = { state: 'blocked', reason: 'releases-off' };
    await start();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Nothing was created.');
    expect(
      within(within(alert).getByRole('list', { name: 'Add Releases' })).getAllByRole('listitem'),
    ).toHaveLength(3);
    check = ready;
    await userEvent.click(button('Set up demo data'));
    expect(await screen.findByRole('region', { name: 'Confirm demo data' })).toBeTruthy();
  });

  it('explains what blocks it, including the fields', async () => {
    check = { state: 'blocked', reason: 'unsuitable-issue-types', fields: ['Team is required'] };
    await start();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Nothing was created.');
    expect(alert.textContent).toContain('Team is required');
  });

  it('offers the existing demo release instead of a second one', async () => {
    releases = [release];
    check = { state: 'exists', releaseId: '42' };
    await start();
    await userEvent.click(await screen.findByRole('button', { name: 'Open the demo release' }));
    expect(await screen.findByRole('heading', { name: 'ContextGuard Demo v1.0' })).toBeTruthy();
    expect(calls('createDemoData')).toHaveLength(0);
  });

  it('explains a rejected page and lets the user try another space', async () => {
    result = { state: 'stopped', step: 'page', reason: 'rejected', items: [] };
    await start();
    await userEvent.selectOptions(await screen.findByRole('combobox'), '77');
    await userEvent.click(button('Create demo data'));
    const panel = await screen.findByRole('region', { name: 'Demo data created' });
    expect(within(panel).getByRole('alert').textContent).toContain('choose another space');
    await userEvent.click(within(panel).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Set up demo data' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Demo data created' })).toBeNull();
    expect(calls('createDemoData')).toHaveLength(1);
  });

  it('shows what exists when creation stops early', async () => {
    const items = created.state === 'created' ? created.items : [];
    result = { state: 'stopped', step: 'issue', reason: 'uncertain', items };
    await start();
    await userEvent.selectOptions(await screen.findByRole('combobox'), '77');
    await userEvent.click(button('Create demo data'));
    const panel = await screen.findByRole('region', { name: 'Demo data created' });
    expect(within(panel).getByRole('alert').textContent).toContain('stopped at an issue');
    expect(within(panel).getAllByRole('listitem')).toHaveLength(2);
    expect(panel.textContent).toContain('Remove these items before trying again.');
  });

  it('warns that items may exist when the answer is lost', async () => {
    result = new Error('lost');
    await start();
    await userEvent.selectOptions(await screen.findByRole('combobox'), '77');
    await userEvent.click(button('Create demo data'));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Some items may have been created.',
    );
    expect(calls('createDemoData')).toHaveLength(1);
  });
});
