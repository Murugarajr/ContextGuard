/** Fixed, fictional text. Nothing here comes from the user, the project or a model. */

export const DEMO_RELEASE_NAME = 'ContextGuard Demo v1.0';
export const DEMO_RELEASE_DESCRIPTION =
  'Fictional demo data created by ContextGuard. Safe to delete.';
export const DEMO_LABEL = 'contextguard-demo';
export const DEMO_PAGE_TITLE = '[Superseded] ContextGuard demo: refund approval';
/** Points left after the findings below, checked by a test that runs the real rules. */
export const DEMO_SCORE = 35;
export const DEMO_SCORE_WITHOUT_PAGE = 50;

type Node = Record<string, unknown>;
const text = (value: string, href?: string): Node => ({
  type: 'text',
  text: value,
  ...(href ? { marks: [{ type: 'link', attrs: { href } }] } : {}),
});
const paragraph = (...content: Node[]): Node => ({ type: 'paragraph', content });
const heading = (value: string): Node => ({
  type: 'heading',
  attrs: { level: 3 },
  content: [text(value)],
});
const document = (...content: Node[]): Node => ({ type: 'doc', version: 1, content });
const NOTICE = paragraph(text('Fictional demo data created by ContextGuard. Safe to delete.'));
const criteria = (value: string): Node[] => [
  heading('Acceptance criteria'),
  paragraph(text(value)),
];

export type DemoIssueId = 'blocker' | 'waiting' | 'outdated' | 'unclear' | 'dependency';
export type DemoIssue = {
  id: DemoIssueId;
  summary: string;
  /** What ContextGuard should find, shown to the user before anything is created. */
  shows: string;
  inRelease: boolean;
  labels: string[];
  description: Node;
};

/** `waiting` is blocked by `dependency`, which stays outside the release. */
export function demoIssues(pageUrl?: string): DemoIssue[] {
  return [
    {
      id: 'blocker',
      summary: '[Demo] Refund receipts show the wrong currency',
      shows: 'Release blocker (−25)',
      inRelease: true,
      labels: [DEMO_LABEL, 'release-blocker'],
      description: document(
        NOTICE,
        paragraph(text('Receipts for refunds outside the United States show US dollars.')),
        ...criteria('Every refund receipt shows the currency of the original payment.'),
      ),
    },
    {
      id: 'waiting',
      summary: '[Demo] Send refunds through the new fraud check',
      shows: 'Dependency that is not done (−20)',
      inRelease: true,
      labels: [DEMO_LABEL],
      description: document(
        NOTICE,
        paragraph(text('This work needs the fraud check service, which another team is building.')),
        ...criteria('Every refund is checked for fraud before the money is returned.'),
      ),
    },
    {
      id: 'outdated',
      summary: '[Demo] Approve refunds automatically',
      shows: pageUrl ? 'Superseded decision (−15)' : 'No finding without the Confluence page',
      inRelease: true,
      labels: [DEMO_LABEL],
      description: document(
        NOTICE,
        paragraph(
          text('Approve refunds without a manual step.'),
          ...(pageUrl ? [text(' Based on the '), text('refund approval decision', pageUrl)] : []),
        ),
        ...criteria('Refunds up to the approved limit are paid without a manual step.'),
      ),
    },
    {
      id: 'unclear',
      summary: '[Demo] Improve the refund status page',
      shows: 'Missing acceptance criteria (−5)',
      inRelease: true,
      labels: [DEMO_LABEL],
      description: document(NOTICE, paragraph(text('Make the refund status page better.'))),
    },
    {
      id: 'dependency',
      summary: '[Demo] Fraud team: release the fraud check service',
      shows: 'The unfinished dependency, outside the release',
      inRelease: false,
      labels: [DEMO_LABEL],
      description: document(
        NOTICE,
        ...criteria('The fraud check service answers refund requests in production.'),
      ),
    },
  ];
}

export const demoPageBody = (): Node =>
  document(
    NOTICE,
    paragraph(text('Status: Superseded')),
    heading('Decision'),
    paragraph(text('Refunds of any amount are approved automatically.')),
    heading('Why it changed'),
    paragraph(text('Refunds above 500 US dollars now need approval from the finance team.')),
  );
