// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke } from '@forge/bridge';
import { ConfluencePageDetails } from '../../src/frontend/components/ConfluencePageDetails';
import { DescriptionReferences } from '../../src/frontend/components/DescriptionReferences';
import { collectionFixture, reference, confluenceTime } from '../fixtures/confluence';
import {
  document,
  pageUrl,
  referencesFor,
  siteUrl,
  textLink,
  descriptionSource,
} from '../fixtures/descriptions';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
beforeEach(() => vi.mocked(invoke).mockReset());
afterEach(cleanup);
const release = { kind: 'version' as const, id: '42' };

describe('selected Confluence page details UI', () => {
  it('shows request-level denial without diagnosing Confluence permissions or retaining a collection time', async () => {
    vi.mocked(invoke).mockResolvedValue({
      ok: false,
      error: { code: 'PERMISSION_DENIED', message: 'Release access unavailable.' },
    });
    render(<ConfluencePageDetails release={release} reference={reference} />);
    await userEvent.click(screen.getByRole('button', { name: 'Collect selected page' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      expect.stringContaining('a specific Confluence permission cause is not established'),
    );
    expect(globalThis.document.querySelector('time')).toBeNull();
  });
  it('renders an explicit site metadata lookup failure with attempt time and no collection time', async () => {
    const fixture = await collectionFixture();
    const attemptedAt = '2026-11-07T23:37:54.000Z';
    vi.mocked(invoke).mockResolvedValue({
      ok: true,
      data: {
        ...fixture,
        reference: null,
        page: { state: 'unavailable', reason: 'site-lookup-failed', attemptedAt },
        labels: { state: 'not-requested' },
        versions: { state: 'not-requested' },
      },
    });
    render(<ConfluencePageDetails release={release} reference={reference} />);
    await userEvent.click(screen.getByRole('button', { name: 'Collect selected page' }));
    expect(
      await screen.findByText(
        /unavailable: The trusted Jira site metadata lookup failed; Confluence was not requested\./,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/No successful collection time is reported/)).toBeTruthy();
    expect(globalThis.document.querySelector(`time[datetime="${attemptedAt}"]`)).toBeTruthy();
    expect(globalThis.document.querySelector(`time[datetime="${confluenceTime}"]`)).toBeNull();
    expect(screen.queryByText('Page response collected')).toBeNull();
    expect(screen.queryByText(/Reference revalidated/)).toBeNull();
    expect(screen.getAllByText('Not requested.')).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('collects only on click, renders empty metadata and literal provenance, and never renders HTML', async () => {
    const result = await collectionFixture();
    if (result.page.state !== 'available') throw new Error('Fixture failed');
    result.page.data.content = {
      state: 'available',
      text: '<script>fixture</script>',
      reasons: [],
    };
    vi.mocked(invoke).mockResolvedValue({ ok: true, data: result });
    render(<ConfluencePageDetails release={release} reference={reference} />);
    expect(screen.getByText('Not requested. Target content was not collected.')).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Collect selected page' }));
    expect(await screen.findByText(/123 · Fixture page/)).toBeTruthy();
    expect(screen.getByText('Explicit null returned')).toBeTruthy();
    expect(invoke).toHaveBeenCalledWith('getConfluencePage', {
      release,
      issueId: '101',
      pageId: '123',
    });
    expect(screen.getByText('<script>fixture</script>')).toBeTruthy();
    expect(globalThis.document.querySelector('script')).toBeNull();
    expect(screen.getByText('No labels returned in the collected response.')).toBeTruthy();
    expect(screen.getByText('No version history returned in the collected response.')).toBeTruthy();
    expect(screen.getByText(/Target classification is unverified/)).toBeTruthy();
    expect(screen.getByText(/not a complete audit history/)).toBeTruthy();
    expect(screen.getByText(/Relationship: references/)).toBeTruthy();
    expect(screen.getAllByText(/Confluence page 123/).length).toBeGreaterThan(0);
    expect(globalThis.document.querySelector(`time[datetime="${confluenceTime}"]`)).toBeTruthy();
    expect(screen.queryByText(/confidence score/i)).toBeNull();
  });
  it('does not label unavailable or partial empty metadata as known empty', async () => {
    const result = await collectionFixture();
    result.labels = { state: 'unavailable', reason: 'missing', attemptedAt: confluenceTime };
    result.versions = {
      state: 'partial',
      items: [],
      evidence: [],
      coverage: { pagesRetrieved: 1, hasMore: null, scope: 'visible-page-versions' },
      reasons: ['malformed-item'],
    };
    vi.mocked(invoke).mockResolvedValue({ ok: true, data: result });
    render(<ConfluencePageDetails release={release} reference={reference} />);
    await userEvent.click(screen.getByRole('button', { name: 'Collect selected page' }));
    expect(await screen.findByText(/requested evidence was absent/)).toBeTruthy();
    expect(screen.getByText(/No entries observed in the retrieved portion/)).toBeTruthy();
    expect(screen.getByText(/Further coverage unknown/)).toBeTruthy();
    expect(screen.queryByText('No labels returned in the collected response.')).toBeNull();
    expect(screen.queryByText('No version history returned in the collected response.')).toBeNull();
  });
  it('removes successful evidence and time when refreshing returns denied evidence, then when the bridge fails', async () => {
    const fixture = await collectionFixture();
    vi.mocked(invoke)
      .mockResolvedValueOnce({ ok: true, data: fixture })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          ...fixture,
          page: { state: 'denied', reason: 'access-denied', attemptedAt: '2026-11-07T13:00:00Z' },
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
      })
      .mockRejectedValueOnce(new Error('private error'));
    render(<ConfluencePageDetails release={release} reference={reference} />);
    await userEvent.click(screen.getByRole('button', { name: 'Collect selected page' }));
    await screen.findByText(/123 · Fixture page/);
    await userEvent.click(screen.getByRole('button', { name: 'Refresh selected page' }));
    expect(await screen.findByText(/response does not establish which permission/)).toBeTruthy();
    expect(screen.queryByText(/123 · Fixture page/)).toBeNull();
    expect(globalThis.document.querySelector(`time[datetime="${confluenceTime}"]`)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Refresh selected page' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      expect.stringContaining('No previously collected page evidence'),
    );
    expect(screen.queryByText(/private error/)).toBeNull();
    expect(screen.queryByText(/Page response collected/)).toBeNull();
  });
  it('replaces old label evidence with an explicit failed metadata state on page refresh', async () => {
    const fixture = await collectionFixture();
    if (!('items' in fixture.labels)) throw new Error('Fixture labels failed');
    const first = { ...fixture, labels: { ...fixture.labels, items: ['old-label'] } };
    const next = {
      ...fixture,
      labels: { state: 'failed', reason: 'upstream-error', attemptedAt: '2026-11-07T13:00:00Z' },
    };
    vi.mocked(invoke)
      .mockResolvedValueOnce({ ok: true, data: first })
      .mockResolvedValueOnce({ ok: true, data: next });
    render(<ConfluencePageDetails release={release} reference={reference} />);
    await userEvent.click(screen.getByRole('button', { name: 'Collect selected page' }));
    await screen.findByText('old-label');
    await userEvent.click(screen.getByRole('button', { name: 'Refresh selected page' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      expect.stringContaining('underlying cause is unverified'),
    );
    expect(screen.queryByText('old-label')).toBeNull();
    const labels = screen.getByRole('region', { name: 'Labels' });
    expect(within(labels).queryByText('No labels returned in the collected response.')).toBeNull();
    expect(within(labels).queryByText(/Metadata page/)).toBeNull();
  });
  it('requires selection and an explicit click for multiple references, and clears evidence on pagination replacement', async () => {
    let resolve!: (value: unknown) => void;
    vi.mocked(invoke).mockImplementationOnce(
      () =>
        new Promise((yes) => {
          resolve = yes;
        }),
    );
    const first = referencesFor(document(textLink(pageUrl('123')), textLink(pageUrl('456'))));
    const { rerender } = render(
      <DescriptionReferences
        evidence={first}
        release={release}
        siteUrl={siteUrl}
        openLink={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Collect selected page' })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Select a reference for PAY-1'), '123');
    expect(invoke).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Collect selected page' }));
    const newer = referencesFor(document(textLink(pageUrl('123'))), {
      ...descriptionSource,
      collectedAt: '2026-11-07T13:00:00Z',
    });
    rerender(
      <DescriptionReferences
        evidence={newer}
        release={release}
        siteUrl={siteUrl}
        openLink={vi.fn()}
      />,
    );
    const region = screen.getByRole('region', { name: 'Confluence evidence for PAY-1 page 123' });
    expect(
      within(region).getByText('Not requested. Target content was not collected.'),
    ).toBeTruthy();
    await act(async () => resolve({ ok: true, data: await collectionFixture() }));
    expect(within(region).queryByText(/123 · Fixture page/)).toBeNull();
    expect(within(region).getByRole('button', { name: 'Collect selected page' })).toBeTruthy();
  });
});
