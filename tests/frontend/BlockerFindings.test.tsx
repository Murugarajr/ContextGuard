// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BlockerFindings } from '../../src/frontend/components/BlockerFindings';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';

afterEach(cleanup);

describe('blocker findings UI', () => {
  it('shows traceable findings and uses the evidence navigation callback', async () => {
    const openEvidence = vi.fn();
    render(<BlockerFindings context={blockerContext} openEvidence={openEvidence} />);
    expect(screen.getByRole('heading', { name: 'Unresolved release blocker: PAY-1' })).toBeTruthy();
    expect(screen.getByText('Severity: critical')).toBeTruthy();
    expect(screen.getByText(/Recommended action: Investigate and resolve PAY-1/)).toBeTruthy();
    expect(document.querySelector('time')?.dateTime).toBe(blockerIssue.collectedAt);
    await userEvent.click(screen.getByRole('button', { name: 'View blocker evidence for PAY-1' }));
    expect(openEvidence).toHaveBeenCalledExactlyOnceWith('/browse/PAY-1', 'PAY-1');
    expect(screen.queryByText(/No release risks|confidence score|ready to release/i)).toBeNull();
  });

  it('limits nonmatches to evaluated issues and exposes skipped issues and incomplete coverage', async () => {
    render(
      <BlockerFindings
        context={{
          ...blockerContext,
          issues: [
            { ...blockerIssue, labels: { state: 'available', value: [] } },
            {
              ...blockerIssue,
              id: '102',
              key: 'PAY-2',
              resolution: { state: 'unavailable', reason: 'missing' },
            },
          ],
          coverage: {
            ...blockerContext.coverage,
            hasMore: true,
            startedFromFirstPage: false,
            uniqueIssuesLoaded: 2,
          },
        }}
        openEvidence={vi.fn()}
      />,
    );
    expect(screen.getByText('No matching blockers in evaluated issues')).toBeTruthy();
    expect(
      screen.getByText('1 evaluated · 1 not evaluated · 2 retrieved visible issues'),
    ).toBeTruthy();
    expect(screen.getByText(/More pages remain; results are partial/)).toBeTruthy();
    expect(screen.getByText(/Retrieval did not start at the first page/)).toBeTruthy();
    await userEvent.click(screen.getByText('Not evaluated: 1 issue — evidence unavailable'));
    expect(screen.getByText('PAY-2: Resolution unavailable or invalid.')).toBeTruthy();
    expect(screen.queryByText(/No release risks/i)).toBeNull();
  });

  it('never presents unavailable or empty evidence as evaluated nonmatches', () => {
    const { rerender } = render(
      <BlockerFindings
        context={{
          ...blockerContext,
          issues: [{ ...blockerIssue, labels: { state: 'unavailable', reason: 'malformed' } }],
        }}
        openEvidence={vi.fn()}
      />,
    );
    expect(screen.getByText('Blocker check not evaluated')).toBeTruthy();
    expect(screen.queryByText('No matching blockers in evaluated issues')).toBeNull();
    rerender(
      <BlockerFindings context={{ ...blockerContext, issues: [] }} openEvidence={vi.fn()} />,
    );
    expect(screen.getByText('No retrieved issues to evaluate')).toBeTruthy();
    expect(screen.queryByText('No matching blockers in evaluated issues')).toBeNull();
  });

  it('replaces duplicate findings and removes them when later observations resolve the issue', () => {
    const { rerender } = render(
      <BlockerFindings
        context={{ ...blockerContext, issues: [blockerIssue, blockerIssue] }}
        openEvidence={vi.fn()}
      />,
    );
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(1);
    rerender(
      <BlockerFindings
        context={{
          ...blockerContext,
          issues: [
            blockerIssue,
            {
              ...blockerIssue,
              resolution: { state: 'available', value: { id: '1', name: 'Fixed' } },
            },
          ],
        }}
        openEvidence={vi.fn()}
      />,
    );
    expect(screen.queryByRole('heading', { name: 'Unresolved release blocker: PAY-1' })).toBeNull();
    expect(screen.getByText('No matching blockers in evaluated issues')).toBeTruthy();
  });
});
