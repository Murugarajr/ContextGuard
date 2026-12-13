import { useEffect, useRef, useState } from 'react';
import { router } from '@forge/bridge';
import { call, errorMessage } from '../api';
import {
  DEMO_LABEL,
  DEMO_PAGE_TITLE,
  DEMO_RELEASE_NAME,
  DEMO_SCORE,
  DEMO_SCORE_WITHOUT_PAGE,
  demoIssues,
} from '../../shared/demo/demoContent';
import type {
  DemoBlockedReason,
  DemoCheck,
  DemoFailureReason,
  DemoItem,
  DemoResult,
  DemoStep,
} from '../../shared/types/demo';

const WITHOUT_PAGE = 'none';

const BLOCKED: Record<DemoBlockedReason, string> = {
  'no-release-permission':
    'You need to be an admin of this project, or a Jira admin, to create a release. Try a project you administer.',
  'no-issue-permission': 'You don’t have permission to create issues in this project.',
  'no-link-permission': 'You don’t have permission to link issues in this project.',
  'no-blocks-link': 'This Jira site has no “is blocked by” link type, which the demo needs.',
  'releases-off':
    'This project doesn’t use releases yet, and the demo needs them. Add Releases, then try again:',
  'unsuitable-issue-types':
    'This project’s issue types don’t fit the demo data. Try another project.',
  'site-unavailable': 'Jira didn’t return its site address, which the demo needs. Try again.',
};

const STEP: Record<DemoStep, string> = {
  page: 'the Confluence page',
  release: 'the release',
  issue: 'an issue',
  link: 'the “is blocked by” link',
};

const REASON: Record<DemoFailureReason, string> = {
  denied: 'You don’t have permission to create it.',
  rejected: 'Atlassian rejected it. An item with the same name may already exist.',
  'rate-limited': 'Atlassian is receiving too many requests.',
  uncertain: 'Atlassian didn’t confirm it, so it may exist. Check before trying again.',
};

/** Created items stay listed after the release list reloads, so this lives in the parent. */
export function DemoItems({ result, retry }: { result: DemoResult; retry: () => void }) {
  const [linkError, setLinkError] = useState('');
  if (result.state !== 'created' && result.state !== 'stopped') return null;
  const open = (item: DemoItem) => {
    setLinkError('');
    void router.open(item.url).catch(() => setLinkError(`Could not open ${item.label}.`));
  };
  return (
    <section className="panel" aria-label="Demo data created">
      {result.state === 'created' ? (
        <>
          <h2>Demo data created</h2>
          <p>
            Collect {result.withPage ? 'the Confluence pages and ' : ''}the dependencies below to
            see the full score: {result.withPage ? DEMO_SCORE : DEMO_SCORE_WITHOUT_PAGE} / 100. If
            the dependency isn’t found yet, wait a few seconds and collect again.
          </p>
        </>
      ) : (
        <>
          <h2>Demo data is incomplete</h2>
          <p className="error-text" role="alert">
            ContextGuard stopped at {STEP[result.step]}.{' '}
            {result.step === 'page' && result.reason === 'rejected'
              ? `Confluence rejected it. The space probably already has a page called “${DEMO_PAGE_TITLE}”. Delete that page or choose another space, then try again.`
              : REASON[result.reason]}
          </p>
        </>
      )}
      {result.items.length > 0 ? (
        <ul aria-label="Created items">
          {result.items.map((item) => (
            <li key={item.url}>
              <button className="link" onClick={() => open(item)}>
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p>No earlier items were created.</p>
          <button onClick={retry}>Try again</button>
        </>
      )}
      {result.items.length > 0 && <RemovalSteps incomplete={result.state === 'stopped'} />}
      {linkError && (
        <p className="error-text" role="alert">
          {linkError}
        </p>
      )}
    </section>
  );
}

function RemovalSteps({ incomplete = false }: { incomplete?: boolean }) {
  return (
    <p className="muted">
      {incomplete ? 'Remove these items before trying again. ' : 'To remove the demo data later: '}
      delete the issues found by searching Jira for <code>labels = {DEMO_LABEL}</code>, the release
      “{DEMO_RELEASE_NAME}”, and the page “{DEMO_PAGE_TITLE}”. ContextGuard can’t delete them.
    </p>
  );
}

/** Creates nothing until the user has seen every item, chosen a space and confirmed. */
export function DemoData({
  onResult,
  openRelease,
}: {
  onResult: (result: DemoResult) => void;
  openRelease: (releaseId: string) => void;
}) {
  const [check, setCheck] = useState<DemoCheck>();
  const [space, setSpace] = useState('');
  const [busy, setBusy] = useState<'checking' | 'creating'>();
  const [error, setError] = useState('');
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function start() {
    setBusy('checking');
    setError('');
    setCheck(undefined);
    setSpace('');
    try {
      const result = await call<DemoCheck>('checkDemoData');
      if (!active.current) return;
      setCheck(result);
      if (result.state === 'ready' && result.spaces.length === 0) setSpace(WITHOUT_PAGE);
    } catch (reason) {
      if (active.current) setError(errorMessage(reason));
    } finally {
      if (active.current) setBusy(undefined);
    }
  }

  async function create() {
    if (busy || !space) return;
    setBusy('creating');
    setError('');
    try {
      const result = await call<DemoResult>('createDemoData', {
        confirmed: true,
        ...(space === WITHOUT_PAGE ? {} : { spaceId: space }),
      });
      if (!active.current) return;
      if (result.state === 'exists' || result.state === 'blocked') setCheck(result);
      else {
        setCheck(undefined);
        onResult(result);
      }
    } catch (reason) {
      if (active.current) {
        setCheck(undefined);
        setError(
          `${errorMessage(reason)} Some items may have been created. Search Jira for “labels = ${DEMO_LABEL}” before trying again.`,
        );
      }
    } finally {
      if (active.current) setBusy(undefined);
    }
  }

  const withPage = space !== WITHOUT_PAGE;
  return (
    <section className="panel" aria-label="Demo data" aria-busy={busy !== undefined}>
      <h2>Try ContextGuard with demo data</h2>
      <p className="muted">
        Creates a small fictional release in this project, so you can see a blocker, an unfinished
        dependency and an outdated decision. You’ll see the full list before anything is created.
      </p>
      {check?.state !== 'ready' && (
        <button disabled={busy !== undefined} onClick={() => void start()}>
          {busy === 'checking' ? 'Checking this project…' : 'Set up demo data'}
        </button>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {check?.state === 'exists' && (
        <div role="status">
          <p>This project already has the demo release. Nothing was created.</p>
          <button onClick={() => openRelease(check.releaseId)}>Open the demo release</button>
          <RemovalSteps />
        </div>
      )}
      {check?.state === 'blocked' && (
        <div role="alert">
          <p className="error-text">Nothing was created. {BLOCKED[check.reason]}</p>
          {check.reason === 'releases-off' && (
            <>
              <ol aria-label="Add Releases">
                <li>In the row of tabs at the top of this project, select +.</li>
                <li>Choose Releases, then Add to navigation.</li>
                <li>Come back to ContextGuard and select Set up demo data.</li>
              </ol>
              <p>If you can’t add Releases, try a company-managed software project.</p>
            </>
          )}
          {check.fields && (
            <ul>
              {check.fields.map((field) => (
                <li key={field}>{field}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {check?.state === 'ready' && (
        <div className="semantic-disclosure" role="region" aria-label="Confirm demo data">
          <h3>Check what will be created</h3>
          {check.confluence === 'available' && check.spaces.length > 0 ? (
            <>
              <label htmlFor="demo-space">Confluence space for the decision page</label>
              <select
                id="demo-space"
                value={space}
                disabled={busy !== undefined}
                onChange={(event) => setSpace(event.target.value)}
              >
                <option value="">Choose a space</option>
                <option value={WITHOUT_PAGE}>Don’t create a page</option>
                {check.spaces.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              {check.moreSpaces && (
                <p className="muted">Only the first {check.spaces.length} spaces are listed.</p>
              )}
            </>
          ) : (
            <p>
              {check.confluence === 'not-connected'
                ? 'ContextGuard isn’t installed in Confluence'
                : check.confluence === 'unavailable'
                  ? 'Confluence spaces couldn’t be read'
                  : 'You can’t see any Confluence spaces'}
              , so the demo won’t include a decision page or the superseded decision finding.
            </p>
          )}
          <p>
            In Jira project{' '}
            <strong>
              {check.project.name} ({check.project.key})
            </strong>
            :
          </p>
          <ul aria-label="Items to create">
            <li>Release “{DEMO_RELEASE_NAME}”</li>
            {demoIssues(withPage ? 'page' : undefined).map((issue) => (
              <li key={issue.id}>
                {check.issueType} “{issue.summary}”: {issue.shows}
              </li>
            ))}
            <li>A link showing that the fraud check blocks the refund work</li>
            {withPage && <li>Confluence page “{DEMO_PAGE_TITLE}”, in the space you choose</li>}
          </ul>
          <p className="muted">
            These are real items that other people in the project can see, and Jira may notify them.
            ContextGuard creates them as you, assigns the issues to you where Jira allows it, and
            can’t delete them.
          </p>
          <div className="semantic-actions">
            <button disabled={busy !== undefined || !space} onClick={() => void create()}>
              {busy === 'creating' ? 'Creating demo data…' : 'Create demo data'}
            </button>
            <button
              className="subtle"
              disabled={busy !== undefined}
              onClick={() => setCheck(undefined)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
