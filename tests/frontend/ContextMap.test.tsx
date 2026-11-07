// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContextMap } from '../../src/frontend/components/ContextMap';
import { assembleReleaseContext } from '../../src/shared/context/releaseContext';
import { blockerContext } from '../fixtures/releaseContext';

afterEach(cleanup);

describe('grouped release context map', () => {
  it('opens a compact grouped view with clear unavailable sources, Jira evidence and no score', async () => {
    const openLink = vi.fn();
    render(<ContextMap context={assembleReleaseContext(blockerContext)} openLink={openLink} />);
    expect(screen.queryByRole('region', { name: 'Jira context group' })).toBeNull();
    await userEvent.click(screen.getByText('Release context map'));
    const jira = await screen.findByRole('region', { name: 'Jira context group' });
    await userEvent.click(
      within(jira).getByRole('button', { name: 'Open PAY-1 from context map' }),
    );
    expect(openLink).toHaveBeenCalledWith('/browse/PAY-1', 'PAY-1');
    const confluence = screen.getByRole('region', { name: 'Confluence context group' });
    expect(within(confluence).getByText(/Not requested in this grouped view/)).toBeTruthy();
    expect(within(confluence).queryByText('No pages in this collected source result.')).toBeNull();
    expect(
      within(screen.getByRole('region', { name: 'Bitbucket context group' })).getByText(
        /Not connected/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Unavailable sources cannot establish absence/)).toBeTruthy();
    expect(screen.queryByText(/confidence score/i)).toBeNull();
  });

  it('distinguishes a collected empty source from denied access and removes data after source replacement', async () => {
    const collected = {
      state: 'available' as const,
      data: [],
      collectedAt: '2026-11-07T12:00:00.000Z',
      coverage: { hasMore: false, scope: 'configured-repositories' },
    };
    const { rerender } = render(
      <ContextMap
        context={assembleReleaseContext(blockerContext, { bitbucket: collected })}
        openLink={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByText('Release context map'));
    expect(
      await screen.findByText('No pull requests in this collected source result.'),
    ).toBeTruthy();
    rerender(
      <ContextMap
        context={assembleReleaseContext(blockerContext, {
          bitbucket: {
            state: 'denied',
            code: 'PERMISSION_DENIED',
            attemptedAt: '2026-11-07T13:00:00.000Z',
          },
        })}
        openLink={vi.fn()}
      />,
    );
    expect(screen.queryByText('No pull requests in this collected source result.')).toBeNull();
    const group = screen.getByRole('region', { name: 'Bitbucket context group' });
    expect(within(group).getByText(/Access denied/)).toBeTruthy();
    expect(group.querySelector('time')).toBeNull();
  });
});
