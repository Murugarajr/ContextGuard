import type { DescriptionReference } from '../../shared/types/description';
import type { ReleaseSelection, ContextField } from '../../shared/types/release';
import type {
  ConfluenceFailure,
  ConfluenceList,
  ConfluenceVersion,
} from '../../shared/types/confluence';
import { CONFLUENCE_LIMITS } from '../../shared/types/confluence';
import { useConfluencePage } from '../hooks/useConfluencePage';

const reasons: Record<ConfluenceFailure['reason'], string> = {
  'not-connected':
    'The runtime installation context reports no Confluence connection for this site.',
  'site-unavailable': 'Trusted Jira site metadata is unavailable; Confluence was not requested.',
  'site-lookup-failed':
    'The trusted Jira site metadata lookup failed; Confluence was not requested.',
  'authentication-required':
    'Authentication is required; the specific cause has not been established.',
  'request-not-allowed':
    'The runtime did not allow this request; the specific configuration cause is unverified.',
  'not-found-or-inaccessible':
    'Not found or inaccessible; the response does not distinguish the cause.',
  'not-current':
    'The page is not current (for example trashed, draft or archived); its content was not used.',
  'access-denied':
    'Access denied; the response does not establish which permission or access rule caused it.',
  'rate-limited': 'The service rate-limited this request.',
  'upstream-error': 'The request failed; the underlying cause is unverified.',
  'response-limit': 'The response exceeded the local parse limit.',
  missing: 'The requested evidence was absent from the response.',
  malformed: 'The response evidence could not be normalized.',
};
const field = <T extends string | number | null>(value: ContextField<T>) =>
  value.state === 'available'
    ? value.value === null
      ? 'Explicit null returned'
      : String(value.value)
    : `Unavailable (${value.reason})`;
function Failure({ value }: { value: ConfluenceFailure }) {
  return (
    <p role={value.state === 'failed' ? 'alert' : undefined}>
      {value.state}: {reasons[value.reason]} Attempted{' '}
      <time dateTime={value.attemptedAt}>{new Date(value.attemptedAt).toLocaleString()}</time>. No
      successful collection time is reported for this response.
    </p>
  );
}
function Metadata<T>({
  name,
  value,
  render,
}: {
  name: string;
  value: ConfluenceList<T>;
  render: (item: T) => string;
}) {
  return (
    <section aria-label={name}>
      <h5>{name}</h5>
      {value.state === 'not-requested' ? (
        <p>Not requested.</p>
      ) : 'items' in value ? (
        <>
          <p>
            {value.state === 'partial' ? 'Partial evidence' : 'Collected response'} ·{' '}
            {value.items.length} visible entries · {value.coverage.pagesRetrieved} metadata pages.{' '}
            {value.coverage.hasMore === null
              ? 'Further coverage unknown.'
              : value.coverage.hasMore
                ? 'More entries remain.'
                : 'API reports no further entries in this read.'}
          </p>
          {value.items.length === 0 && (
            <p>
              {value.state === 'available'
                ? `No ${name.toLowerCase()} returned in the collected response.`
                : 'No entries observed in the retrieved portion; absence is not established.'}
            </p>
          )}
          <ul>
            {value.items.map((item, i) => (
              <li key={i}>{render(item)}</li>
            ))}
          </ul>
          {value.reasons.length > 0 && <p>Coverage limitations: {value.reasons.join(', ')}.</p>}
          {value.evidence.map((evidence, i) => (
            <p key={i}>
              Metadata page {i + 1} collected{' '}
              <time dateTime={evidence.collectedAt}>
                {new Date(evidence.collectedAt).toLocaleString()}
              </time>{' '}
              · Confluence page {evidence.pageId}, {evidence.endpoint} route.
            </p>
          ))}
          {value.continuationFailure && <Failure value={value.continuationFailure} />}
        </>
      ) : (
        <Failure value={value} />
      )}
    </section>
  );
}

export function ConfluencePageDetails({
  release,
  reference,
}: {
  release: ReleaseSelection;
  reference: DescriptionReference;
}) {
  const { state, collect } = useConfluencePage(release, reference);
  const result = state?.status === 'returned' ? state.result : undefined;
  return (
    <section
      aria-label={`Confluence evidence for ${reference.source.issueKey} page ${reference.pageId}`}
    >
      <h4>Selected Confluence page evidence</h4>
      <p>
        Source issue {reference.source.issueKey} → page {reference.pageId}. Relationship:
        references. This hyperlink appears in the collected issue description; it does not establish
        implementation, approval or release readiness.
      </p>
      {!state && <p>Not requested. Target content was not collected.</p>}
      <button disabled={state?.status === 'loading'} onClick={() => void collect()}>
        {!state ? 'Collect selected page' : 'Refresh selected page'}
      </button>
      {state?.status === 'loading' && (
        <p role="status">Collecting selected page… Previous page evidence is not displayed.</p>
      )}
      {state && ['failed', 'denied', 'unavailable'].includes(state.status) && (
        <p role="alert">
          {state.status === 'denied'
            ? 'The collection request was denied before page evidence could be returned; a specific Confluence permission cause is not established.'
            : state.status === 'unavailable'
              ? 'The selected reference context is unavailable or could not be verified.'
              : 'The collection request failed before page evidence could be returned.'}{' '}
          No previously collected page evidence is displayed as current. Jira release context
          remains separate.
        </p>
      )}
      {result && (
        <>
          {result.reference && (
            <p>
              Reference revalidated in {result.reference.source.issueKey} at{' '}
              <time dateTime={result.reference.source.collectedAt}>
                {new Date(result.reference.source.collectedAt).toLocaleString()}
              </time>{' '}
              · {result.reference.occurrences.length} hyperlink occurrences.
            </p>
          )}
          {result.page.state === 'available' ? (
            <>
              <dl>
                <dt>Page</dt>
                <dd>
                  {result.pageId} · {field(result.page.data.title)}
                </dd>
                <dt>Version</dt>
                <dd>{field(result.page.data.version)}</dd>
                <dt>Returned owner ID</dt>
                <dd>{field(result.page.data.ownerId)}</dd>
                <dt>Version time</dt>
                <dd>{field(result.page.data.modifiedAt)}</dd>
                <dt>Page response collected</dt>
                <dd>
                  <time dateTime={result.page.evidence.collectedAt}>
                    {new Date(result.page.evidence.collectedAt).toLocaleString()}
                  </time>
                </dd>
              </dl>
              {result.page.data.content.state === 'unavailable' ? (
                <p>Page text unavailable ({result.page.data.content.reason}).</p>
              ) : (
                <>
                  {result.page.data.content.state === 'partial' && (
                    <p>Partial page text: {result.page.data.content.reasons.join(', ')}.</p>
                  )}
                  <p className="context-text">
                    {result.page.data.content.text ||
                      (result.page.data.content.state === 'available'
                        ? 'Collected document contains no extracted text.'
                        : 'No text observed in the inspected portion.')}
                  </p>
                </>
              )}
              <p>
                Source: Confluence page {result.page.evidence.pageId} · page retrieval route ·{' '}
                {result.page.evidence.url}
              </p>
            </>
          ) : (
            <Failure value={result.page} />
          )}
          <Metadata name="Labels" value={result.labels} render={(item) => item} />
          <Metadata<ConfluenceVersion>
            name="Version history"
            value={result.versions}
            render={(item) => `Version ${item.number} · ${field(item.createdAt)}`}
          />
        </>
      )}
      <p className="muted">
        Target classification is unverified. Collection time records retrieval, not index freshness.
        History is a bounded visible response, not a complete audit history. Limits:{' '}
        {CONFLUENCE_LIMITS.metadataPages} pages per metadata route,{' '}
        {CONFLUENCE_LIMITS.labelsPerPage} labels and {CONFLUENCE_LIMITS.versionsPerPage} versions
        per page; text 20,000 characters, 1,000 elements, depth 24.
      </p>
    </section>
  );
}
