// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContextMap } from '../../src/frontend/components/ContextMap';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
  toTeamworkGraphSourceResult,
} from '../../src/shared/context/releaseContext';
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

  it('displays collected Confluence pages alongside cap-limited and failed pages', async () => {
    const openLink = vi.fn();
    const collectedAt = '2026-12-05T12:00:00.000Z';
    const confluence = toConfluenceSourceResult({
      state: 'completed',
      collectedAt,
      totalReferences: 3,
      fetchedCount: 2,
      cappedCount: 1,
      jiraHasMore: false,
      jiraDescriptionsPartial: false,
      pageStates: [
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          collectedAt,
          data: {
            title: { state: 'available', value: 'Refund Decision' },
            version: { state: 'available', value: 2 },
            ownerId: { state: 'available', value: 'owner-1' },
            modifiedAt: { state: 'available', value: '2026-11-20T12:00:00.000Z' },
            content: { state: 'available', text: 'Decision details', reasons: [] },
            classification: 'unverified',
          },
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
        {
          state: 'denied',
          pageId: '229703',
          url: '/wiki/pages/viewpage.action?pageId=229703',
          referencedBy: [],
          reason: 'access-denied',
          attemptedAt: collectedAt,
        },
        {
          state: 'not-collected',
          pageId: '229704',
          url: '/wiki/pages/viewpage.action?pageId=229704',
          referencedBy: [],
          reason: 'limit-reached',
        },
      ],
    });

    render(
      <ContextMap
        context={assembleReleaseContext(blockerContext, { confluence })}
        openLink={openLink}
      />,
    );
    await userEvent.click(screen.getByText('Release context map'));
    const group = screen.getByRole('region', { name: 'Confluence context group' });
    expect(within(group).getByText('Collected pages')).toBeTruthy();
    expect(within(group).getByText('Attempted but unavailable or failed')).toBeTruthy();
    expect(within(group).getByText('Not collected due to cap')).toBeTruthy();
    await userEvent.click(within(group).getByRole('button', { name: 'Refund Decision' }));
    expect(openLink).toHaveBeenCalledWith(
      '/wiki/pages/viewpage.action?pageId=229702',
      'Refund Decision',
    );
    expect(within(group).getByText(/Version 2/)).toBeTruthy();
    expect(within(group).getByText(/Referenced by PAY-1/)).toBeTruthy();
    expect(within(group).getByText(/Page 229703: Access denied \(access-denied\)/)).toBeTruthy();
    expect(
      within(group).getByText(/Page 229704: Not collected \(per-release page cap reached\)/),
    ).toBeTruthy();
  });

  it('distinguishes pages not requested after an early stop separately from failed and capped pages', async () => {
    const collectedAt = '2026-12-07T10:00:00.000Z';
    const confluence = toConfluenceSourceResult({
      state: 'completed',
      collectedAt,
      totalReferences: 3,
      fetchedCount: 2,
      cappedCount: 0,
      jiraHasMore: false,
      jiraDescriptionsPartial: false,
      pageStates: [
        {
          state: 'collected',
          pageId: '229701',
          url: '/wiki/pages/viewpage.action?pageId=229701',
          referencedBy: [],
          collectedAt,
          data: {
            title: { state: 'available', value: 'Spec 1' },
            version: { state: 'available', value: 1 },
            ownerId: { state: 'available', value: 'owner-1' },
            modifiedAt: { state: 'available', value: '2026-12-06T10:00:00.000Z' },
            content: { state: 'available', text: 'Spec details', reasons: [] },
            classification: 'unverified',
          },
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
        {
          state: 'unavailable',
          pageId: '999999999',
          url: '/wiki/pages/viewpage.action?pageId=999999999',
          referencedBy: [],
          reason: 'rate-limited',
          attemptedAt: collectedAt,
        },
        {
          state: 'not-collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [],
          reason: 'rate-limited',
        },
      ],
    });

    render(
      <ContextMap
        context={assembleReleaseContext(blockerContext, { confluence })}
        openLink={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByText('Release context map'));
    const group = screen.getByRole('region', { name: 'Confluence context group' });
    expect(within(group).getByText('Collected pages')).toBeTruthy();
    expect(within(group).getByText('Attempted but unavailable or failed')).toBeTruthy();
    expect(within(group).getByText('Pages not requested')).toBeTruthy();
    expect(within(group).queryByText('Not collected due to cap')).toBeNull();
    expect(within(group).getByText(/Page 229702: Not collected \(rate-limited\)/)).toBeTruthy();
  });

  it('displays collected, omitted/unavailable, capped, and not-requested cross-release dependencies separately', async () => {
    const openLink = vi.fn();
    const collectedAt = '2026-12-07T12:00:00.000Z';
    const teamworkGraph = toTeamworkGraphSourceResult({
      state: 'completed',
      collectedAt,
      totalTargetsDiscovered: 4,
      fetchedRequests: 2,
      cappedCount: 1,
      jiraHasMore: true,
      dependencyStates: [
        {
          state: 'collected',
          targetIssueId: '901',
          targetAri: 'ari:cloud:jira:cloud-12345678:issue/901',
          targetKey: 'PLAT-1',
          summary: 'Provision billing API',
          title: 'PLAT-1: Provision billing API',
          webUrl: 'https://contextguard-dev.atlassian.net/browse/PLAT-1',
          relationshipBasis: 'BLOCKED_BY',
          statusName: 'In Progress',
          statusCategoryKey: 'indeterminate',
          readiness: 'not-ready',
          readinessReason: 'missing',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          collectedAt,
        },
        {
          state: 'unavailable',
          targetIssueId: '902',
          targetKey: 'SEC-2',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          reason: 'omitted-or-inaccessible',
          attemptedAt: collectedAt,
        },
        {
          state: 'not-collected',
          targetIssueId: '903',
          targetKey: 'OPS-3',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          reason: 'limit-reached',
        },
        {
          state: 'not-collected',
          targetIssueId: '904',
          targetKey: 'FIN-4',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          reason: 'rate-limited',
        },
      ],
    });

    render(
      <ContextMap
        context={assembleReleaseContext(blockerContext, { teamworkGraph })}
        openLink={openLink}
      />,
    );
    await userEvent.click(screen.getByText('Release context map'));
    const group = screen.getByRole('region', { name: 'Graph context group' });
    await userEvent.click(
      within(group).getByRole('button', { name: 'Open PLAT-1 from context map' }),
    );
    expect(openLink).toHaveBeenCalledWith(
      'https://contextguard-dev.atlassian.net/browse/PLAT-1',
      'PLAT-1',
    );
    expect(
      within(group).getByText('Attempted dependencies unavailable, omitted, or failed'),
    ).toBeTruthy();
    expect(within(group).getByText(/SEC-2/)).toBeTruthy();
    expect(within(group).getByText('Dependencies not collected due to cap')).toBeTruthy();
    expect(within(group).getByText(/OPS-3/)).toBeTruthy();
    expect(within(group).getByText('Dependencies not requested')).toBeTruthy();
    expect(within(group).getByText(/FIN-4/)).toBeTruthy();
    expect(
      within(group).getByText(/Additional Jira release issues beyond the bounded scan cap/),
    ).toBeTruthy();
  });

  it('displays grouped source-issue query failures separately from individually omitted targets', async () => {
    const collectedAt = '2026-12-07T12:00:00.000Z';
    const teamworkGraph = toTeamworkGraphSourceResult({
      state: 'completed',
      collectedAt,
      totalTargetsDiscovered: 2,
      fetchedRequests: 2,
      cappedCount: 1,
      jiraHasMore: false,
      sourceFailures: [
        {
          issueId: '101',
          issueKey: 'PAY-122',
          issueUrl: '/browse/PAY-122',
          state: 'failed',
          reason: 'graphql-error',
          attemptedAt: collectedAt,
        },
      ],
      dependencyStates: [
        {
          state: 'not-collected',
          targetIssueId: '901',
          targetKey: 'PLAT-9',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-122', issueUrl: '/browse/PAY-122', collectedAt },
          ],
          reason: 'source-query-failed',
          sourceFailureReason: 'graphql-error',
        },
        {
          state: 'not-collected',
          targetIssueId: '902',
          targetKey: 'OPS-3',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-122', issueUrl: '/browse/PAY-122', collectedAt },
          ],
          reason: 'limit-reached',
        },
      ],
    });

    render(
      <ContextMap
        context={assembleReleaseContext(blockerContext, { teamworkGraph })}
        openLink={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByText('Release context map'));
    const group = screen.getByRole('region', { name: 'Graph context group' });
    expect(
      within(group).getByText('Attempted source issue queries unavailable or failed'),
    ).toBeTruthy();
    expect(within(group).getByText(/PAY-122/)).toBeTruthy();
    expect(within(group).getByText('Dependencies not requested')).toBeTruthy();
    expect(within(group).getByText(/PLAT-9/)).toBeTruthy();
    expect(within(group).getByText('Dependencies not collected due to cap')).toBeTruthy();
    expect(within(group).getByText(/OPS-3/)).toBeTruthy();
  });
});
