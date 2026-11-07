// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DescriptionReferences } from '../../src/frontend/components/DescriptionReferences';
import {
  descriptionSource,
  document as adfDocument,
  inlineCard,
  pageUrl,
  referencesFor,
  siteUrl,
  textLink,
} from '../fixtures/descriptions';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));

afterEach(cleanup);

describe('description reference details', () => {
  it('shows source evidence and a narrowly defined relationship without fetching or classifying the target', async () => {
    const openLink = vi.fn();
    const evidence = referencesFor(
      adfDocument(textLink(pageUrl('123')), inlineCard('/wiki/pages/viewpage.action?pageId=123')),
    );
    render(<DescriptionReferences evidence={evidence} siteUrl={siteUrl} openLink={openLink} />);
    expect(
      screen.getByText('1 supported reference in inspected description content.'),
    ).toBeTruthy();
    expect(
      screen.getByText('This hyperlink appears in the collected issue description.'),
    ).toBeTruthy();
    expect(screen.getByText('2 occurrences recorded in this issue description.')).toBeTruthy();
    expect(
      screen.getByText(/Target content was not collected; target classification is unverified/),
    ).toBeTruthy();
    expect(
      screen.getByText(/Collection time does not guarantee Jira index freshness/),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /Extraction limits: 1000 document elements, nesting depth 24, and 200 hyperlink occurrences/,
      ),
    ).toBeTruthy();
    expect(document.querySelector('time')?.dateTime).toBe(descriptionSource.collectedAt);
    await userEvent.click(screen.getByRole('button', { name: 'Source issue PAY-1' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Open referenced page 123 from PAY-1' }),
    );
    expect(openLink.mock.calls).toEqual([
      ['/browse/PAY-1', 'PAY-1'],
      ['/wiki/pages/viewpage.action?pageId=123', 'Confluence page 123'],
    ]);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('counts all supported references and lets the user select each without hiding the scope', async () => {
    render(
      <DescriptionReferences
        evidence={referencesFor(adfDocument(textLink(pageUrl('123')), textLink(pageUrl('456'))))}
        siteUrl={siteUrl}
        openLink={vi.fn()}
      />,
    );
    expect(
      screen.getByText('2 supported references in inspected description content.'),
    ).toBeTruthy();
    const selector = screen.getByLabelText('Select a reference for PAY-1');
    expect(screen.queryByRole('button', { name: /Open referenced page/ })).toBeNull();
    await userEvent.selectOptions(selector, '123');
    expect(screen.getByRole('button', { name: /Open referenced page 123/ })).toBeTruthy();
    await userEvent.selectOptions(selector, '456');
    expect(screen.getByRole('button', { name: /Open referenced page 456/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Open referenced page 123/ })).toBeNull();
  });

  it('resets a selection when refreshed evidence changes, and never restores a removed choice', async () => {
    const first = referencesFor(adfDocument(textLink(pageUrl('123')), textLink(pageUrl('456'))));
    const props = { siteUrl, openLink: vi.fn() };
    const { rerender } = render(<DescriptionReferences {...props} evidence={first} />);
    await userEvent.selectOptions(screen.getByRole('combobox'), '456');
    const replacement = referencesFor(
      adfDocument(textLink(pageUrl('789')), textLink(pageUrl('456'))),
      { ...descriptionSource, collectedAt: '2026-11-04T18:00:00.000Z' },
    );
    rerender(<DescriptionReferences {...props} evidence={replacement} />);
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('');
    expect(screen.queryByRole('button', { name: /Open referenced page/ })).toBeNull();
    expect(document.querySelector('time')?.dateTime).toBe('2026-11-04T18:00:00.000Z');
    rerender(
      <DescriptionReferences {...props} evidence={{ state: 'unavailable', reason: 'missing' }} />,
    );
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Open referenced page/ })).toBeNull();
    rerender(<DescriptionReferences {...props} evidence={first} />);
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('');
  });

  it.each(['missing', 'malformed'] as const)(
    'distinguishes %s description from a known no-reference result',
    (reason) => {
      render(
        <DescriptionReferences
          evidence={{ state: 'unavailable', reason }}
          siteUrl={siteUrl}
          openLink={vi.fn()}
        />,
      );
      expect(
        screen.getByText(
          reason === 'missing' ? /Description unavailable/ : /Description evidence malformed/,
        ),
      ).toBeTruthy();
      expect(screen.queryByText(/No supported Confluence references/)).toBeNull();
      expect(document.querySelector('time')).toBeNull();
    },
  );

  it('shows unsupported links as successful collection with exclusions, including when site context is absent', () => {
    render(
      <DescriptionReferences
        evidence={referencesFor(
          adfDocument(textLink('https://example.com/requirements'), inlineCard('/wiki/x/short')),
        )}
        openLink={vi.fn()}
      />,
    );
    expect(
      screen.getByText('No supported Confluence references in this collected description.'),
    ).toBeTruthy();
    expect(screen.getByText(/2 unsupported or unsafe links excluded/)).toBeTruthy();
    expect(
      screen.getByText(/Unsupported links do not mean description collection failed/),
    ).toBeTruthy();
    expect(screen.queryByText(/Site context unavailable/)).toBeNull();
    expect(screen.queryByText(/Partial extraction/)).toBeNull();
    expect(document.querySelector('time')?.dateTime).toBe(descriptionSource.collectedAt);
  });

  it('marks partial extraction explicitly while retaining usable references', () => {
    render(
      <DescriptionReferences
        evidence={referencesFor(adfDocument(textLink(pageUrl('123')), null))}
        siteUrl={siteUrl}
        openLink={vi.fn()}
      />,
    );
    expect(screen.getByText(/Partial extraction: malformed content fragments/)).toBeTruthy();
    expect(screen.getByText(/Counts cover inspected content only/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Open referenced page 123/ })).toBeTruthy();
  });

  it('does not call a partial zero-reference extraction complete', () => {
    render(
      <DescriptionReferences
        evidence={referencesFor(adfDocument(null))}
        siteUrl={siteUrl}
        openLink={vi.fn()}
      />,
    );
    expect(screen.getByText(/No supported references found in the inspected portion/)).toBeTruthy();
    expect(
      screen.queryByText('No supported Confluence references in this collected description.'),
    ).toBeNull();
  });

  it('preserves collected evidence but disables target selection and navigation when site context is unavailable', () => {
    render(
      <DescriptionReferences
        evidence={referencesFor(adfDocument(textLink(pageUrl('123'))))}
        openLink={vi.fn()}
      />,
    );
    expect(screen.getByText(/Description collected. Site context unavailable/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Open referenced page/ })).toBeNull();
    expect(screen.queryByText(/No supported Confluence references/)).toBeNull();
  });
});
