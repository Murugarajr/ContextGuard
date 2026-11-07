// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { JiraEvidenceDetails } from '../../src/frontend/components/JiraEvidenceDetails';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';

afterEach(cleanup);
const collectedAt = '2026-11-07T12:00:00.000Z';
const doc = (...content: unknown[]) => ({ type: 'doc', version: 1, content });
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const heading = {
  type: 'heading',
  attrs: { level: 2 },
  content: [{ type: 'text', text: 'Acceptance criteria' }],
};
const link = {
  id: '30',
  type: { id: '10', name: 'Custom relationship', inward: 'received from', outward: 'supplies to' },
  outwardIssue: { id: '200', key: 'OTHER-1' },
};
const normalize = (fields: Record<string, unknown>, time = collectedAt) =>
  normalizeJiraContext(fields, 'PAY-1', time);

describe('additional Jira evidence UI', () => {
  it('preserves returned relationship meaning, navigation, collection time and scope disclaimers', async () => {
    const openLink = vi.fn();
    const context = normalize({
      issuelinks: [link],
      reporter: { accountId: 'reporter', displayName: 'Fixture Reporter' },
      fixVersions: [{ id: '10000', name: 'Atlas Payments v4.2' }],
    });
    render(<JiraEvidenceDetails context={context} openLink={openLink} />);
    await userEvent.click(screen.getByText('Additional Jira context'));
    expect(screen.getAllByText('Fixture Reporter')).toHaveLength(2);
    expect(screen.getByText(/PAY-1 supplies to/)).toBeTruthy();
    expect(screen.getByText(/Custom relationship \(10\), outward/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'OTHER-1' }));
    expect(openLink).toHaveBeenCalledWith('/browse/OTHER-1', 'OTHER-1');
    expect(document.querySelector(`time[datetime="${collectedAt}"]`)).toBeTruthy();
    expect(screen.getByText(/not every participant/)).toBeTruthy();
    expect(screen.getByText(/Referenced issue content was not separately collected/)).toBeTruthy();
    expect(screen.getByText(/At most 100 items/)).toBeTruthy();
    expect(screen.queryByText('Unreleased')).toBeNull();
  });

  it('shows known empty values distinctly from missing and malformed evidence', () => {
    const { rerender } = render(
      <JiraEvidenceDetails
        context={normalize({
          issuelinks: [],
          fixVersions: [],
          parent: null,
          description: null,
          comment: { startAt: 0, total: 0, comments: [] },
        })}
        openLink={vi.fn()}
      />,
    );
    expect(screen.getByText('No issue links in collected field.')).toBeTruthy();
    expect(screen.getByText('Description explicitly empty.')).toBeTruthy();
    expect(screen.getByText('No parent explicitly returned')).toBeTruthy();
    expect(screen.getByText('No comments in the collected page.')).toBeTruthy();
    rerender(
      <JiraEvidenceDetails
        context={normalize({ issuelinks: null, description: 'invalid' })}
        openLink={vi.fn()}
      />,
    );
    expect(screen.queryByText('No issue links in collected field.')).toBeNull();
    expect(screen.queryByText('Description explicitly empty.')).toBeNull();
    expect(screen.getByText('Description unavailable (malformed).')).toBeTruthy();
    expect(screen.getAllByText(/Unavailable \(missing\)/).length).toBeGreaterThan(0);
  });

  it('discloses partial link and comment coverage, without turning uninspected criteria into absence', () => {
    render(
      <JiraEvidenceDetails
        context={normalize({
          issuelinks: [{}],
          description: doc({ type: 'media' }),
          comment: { startAt: 0, total: 3, comments: [{ id: '1', body: doc(p('First comment')) }] },
        })}
        openLink={vi.fn()}
      />,
    );
    expect(
      screen.getByText(/Partial evidence: some returned items could not be read/),
    ).toBeTruthy();
    expect(screen.getByText(/More comment pages remain uncollected/)).toBeTruthy();
    expect(
      screen.getByText('Acceptance-criteria section unavailable (partial-description).'),
    ).toBeTruthy();
    expect(
      screen.queryByText('No explicit Acceptance criteria section in this collected description.'),
    ).toBeNull();
    expect(screen.queryByText('Description explicitly empty.')).toBeNull();
    expect(screen.getByText('No readable text in inspected content.')).toBeTruthy();
  });

  it('renders description/criteria as escaped plain text and never treats prose as a verified criteria section', () => {
    const { container, rerender } = render(
      <JiraEvidenceDetails
        context={normalize({ description: doc(heading, p('<script>unsafe text</script>')) })}
        openLink={vi.fn()}
      />,
    );
    expect(screen.getByText('<script>unsafe text</script>')).toBeTruthy();
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText(/Custom fields and other sources were not inspected/)).toBeTruthy();
    rerender(
      <JiraEvidenceDetails
        context={normalize({ description: doc(p('Acceptance criteria: prose')) })}
        openLink={vi.fn()}
      />,
    );
    expect(
      screen.getByText('No explicit Acceptance criteria section in this collected description.'),
    ).toBeTruthy();
  });

  it('replaces old link and description evidence when new collection is unavailable instead of retaining it', () => {
    const { rerender } = render(
      <JiraEvidenceDetails
        context={normalize({ issuelinks: [link], description: doc(p('Old evidence')) })}
        openLink={vi.fn()}
      />,
    );
    expect(screen.getByText('Old evidence')).toBeTruthy();
    rerender(
      <JiraEvidenceDetails
        context={normalize({}, '2026-11-07T13:00:00.000Z')}
        openLink={vi.fn()}
      />,
    );
    expect(screen.queryByText('Old evidence')).toBeNull();
    expect(screen.queryByText('OTHER-1')).toBeNull();
    expect(document.querySelector(`time[datetime="${collectedAt}"]`)).toBeNull();
    expect(screen.getByText('Description unavailable (missing).')).toBeTruthy();
    rerender(<JiraEvidenceDetails openLink={vi.fn()} />);
    expect(screen.getByText('Additional Jira context unavailable.')).toBeTruthy();
  });
});
