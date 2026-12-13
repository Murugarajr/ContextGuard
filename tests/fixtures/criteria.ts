const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

/** A Jira description containing one paragraph. */
export const adf = (text: string) => ({ type: 'doc', version: 1, content: [paragraph(text)] });

/** A Jira description with an "Acceptance criteria" heading and this text below it. */
export const criteria = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Acceptance criteria' }],
    },
    paragraph(text),
  ],
});
