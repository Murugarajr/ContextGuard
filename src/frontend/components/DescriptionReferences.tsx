import { useState } from 'react';
import type { ReleaseSelection } from '../../shared/types/release';
import { ConfluencePageDetails } from './ConfluencePageDetails';
import {
  DESCRIPTION_LIMITS,
  scopeDescriptionReferences,
} from '../../shared/context/descriptionReferences';
import type {
  CollectedDescriptionReferences,
  DescriptionReferences as ReferenceEvidence,
} from '../../shared/types/description';

type Props = {
  evidence: ReferenceEvidence;
  siteUrl?: string;
  openLink: (url: string, label: string) => void;
  release?: ReleaseSelection;
};

export function DescriptionReferences({ evidence, siteUrl, openLink, release }: Props) {
  const scoped = scopeDescriptionReferences(evidence, siteUrl);
  if (scoped.state === 'unavailable')
    return (
      <div className="description-references">
        <h3>Description references</h3>
        <p>
          {scoped.reason === 'missing'
            ? 'Description unavailable: Jira did not return the field.'
            : 'Description evidence malformed: references could not be extracted.'}
        </p>
      </div>
    );
  if (scoped.state === 'site-unavailable')
    return (
      <div className="description-references">
        <h3>Description references</h3>
        <p>
          Description collected. Site context unavailable; same-site references and target
          navigation cannot be established.
        </p>
        <ExtractionSummary collection={scoped.collection} />
        <p>Source issue {scoped.collection.source.issueKey} · Jira description</p>
        <p>
          Description collected{' '}
          <time dateTime={scoped.collection.source.collectedAt}>
            {new Date(scoped.collection.source.collectedAt).toLocaleString()}
          </time>
        </p>
        <p>
          Target content was not collected; target classification is unverified. Page access is not
          verified.
        </p>
        <p className="muted">Collection time does not guarantee Jira index freshness.</p>
      </div>
    );
  // Candidate changes reset the transient selection; no removed selection can reappear later.
  const selectionKey = JSON.stringify(scoped.references);
  return (
    <ReferenceSelection
      key={selectionKey}
      collection={scoped}
      openLink={openLink}
      release={release}
    />
  );
}

function ReferenceSelection({
  collection,
  openLink,
  release,
}: {
  collection: CollectedDescriptionReferences;
  openLink: Props['openLink'];
  release: Props['release'];
}) {
  const [selectedId, setSelectedId] = useState('');
  const references = collection.references;
  const selected =
    references.length === 1 ? references[0] : references.find((ref) => ref.pageId === selectedId);
  return (
    <section
      className="description-references"
      aria-label={`Description references for ${collection.source.issueKey}`}
    >
      <h3>Description references</h3>
      <p>
        {references.length} supported {references.length === 1 ? 'reference' : 'references'} in
        inspected description content.
      </p>
      <ExtractionSummary collection={collection} />
      {references.length === 0 && (
        <p>
          {collection.extraction === 'partial'
            ? 'No supported references found in the inspected portion; uninspected content may contain more.'
            : 'No supported Confluence references in this collected description.'}
        </p>
      )}
      {references.length > 1 && (
        <>
          <label htmlFor={`reference-${collection.source.issueId}`}>
            Select a reference for {collection.source.issueKey}
          </label>
          <select
            id={`reference-${collection.source.issueId}`}
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            <option value="">Choose a reference</option>
            {references.map((ref) => (
              <option key={ref.pageId} value={ref.pageId}>
                Confluence page {ref.pageId}
              </option>
            ))}
          </select>
        </>
      )}
      <dl>
        <dt>Source issue</dt>
        <dd>
          <button
            className="link"
            onClick={() => openLink(collection.source.issueUrl, collection.source.issueKey)}
          >
            Source issue {collection.source.issueKey}
          </button>{' '}
          · Jira description
        </dd>
        <dt>Description collected</dt>
        <dd>
          <time dateTime={collection.source.collectedAt}>
            {new Date(collection.source.collectedAt).toLocaleString()}
          </time>
        </dd>
        {selected && (
          <>
            <dt>Target</dt>
            <dd>
              <button
                className="link"
                onClick={() => openLink(selected.url, `Confluence page ${selected.pageId}`)}
              >
                Open referenced page {selected.pageId} from {selected.source.issueKey}
              </button>
              <span className="reference-url">{selected.url}</span>
            </dd>
            <dt>Relationship</dt>
            <dd>references</dd>
            <dt>Relationship basis</dt>
            <dd>This hyperlink appears in the collected issue description.</dd>
            <dt>Source locations</dt>
            <dd>
              {selected.occurrences.length}{' '}
              {selected.occurrences.length === 1 ? 'occurrence recorded' : 'occurrences recorded'}{' '}
              in this issue description.
            </dd>
          </>
        )}
      </dl>
      {selected && release ? (
        <ConfluencePageDetails release={release} reference={selected} />
      ) : (
        <p>
          Target content was not collected; target classification is unverified. Page access is not
          verified.
        </p>
      )}
      <p className="muted">Collection time does not guarantee Jira index freshness.</p>
    </section>
  );
}

function ExtractionSummary({ collection }: { collection: CollectedDescriptionReferences }) {
  return (
    <>
      <p className="muted">
        Supported formats: explicit hyperlink marks and URL inline cards, using same-site Confluence
        page URLs. Other formats are outside this extraction.
      </p>
      <p className="muted">
        Extraction limits: {DESCRIPTION_LIMITS.elements} document elements, nesting depth{' '}
        {DESCRIPTION_LIMITS.depth}, and {DESCRIPTION_LIMITS.links} hyperlink occurrences.
      </p>
      {collection.extraction === 'partial' && (
        <p className="scope-note">
          Partial extraction:{' '}
          {collection.limits
            .map(
              (reason) =>
                ({
                  'node-limit': 'document element limit reached',
                  'depth-limit': 'nesting limit reached',
                  'link-limit': 'link occurrence limit reached',
                  'malformed-fragment': 'malformed content fragments',
                  'unsupported-node': 'unsupported document elements',
                })[reason],
            )
            .join('; ')}
          . Counts cover inspected content only.
        </p>
      )}
      {collection.unsupportedLinks > 0 && (
        <p>
          {collection.unsupportedLinks} unsupported or unsafe{' '}
          {collection.unsupportedLinks === 1 ? 'link excluded' : 'links excluded'} (
          {collection.unsupportedReasons
            .map(
              (reason) =>
                ({
                  'unsafe-or-invalid-url': 'invalid or unsafe URL',
                  'unsupported-target': 'unsupported target form',
                  'inline-card-data': 'embedded card data without a URL',
                  'cross-site': 'different site',
                })[reason],
            )
            .join(', ')}
          ). Unsupported links do not mean description collection failed.
        </p>
      )}
    </>
  );
}
