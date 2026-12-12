# Forge LLMs data-handling enquiry (D8)

**Status:** drafted 2026-12-12, **not yet sent**. Send through Atlassian developer support (https://developer.atlassian.com/support) or the Forge developer community, and record the reply and date here and in `DECISIONS.md`.

Until written answers arrive, semantic claim analysis is limited to temporary, synthetic data on the development site. It is not enabled or advertised for real releases or production use.

---

**Subject:** Forge LLMs data handling: inference region, retention, training use and sub-processors

Hello,

We are building a Forge app (development environment only, so far) that uses the Forge LLMs API (`llm` module, `@forge/llm`) to extract structured claims from Confluence pages and Jira issue fields that the invoking user can already see. Before we send any customer content, we need written answers on data handling. The current documentation, the GA announcement (29 July 2026) and the preview announcement don't cover these points:

1. **Inference location.** Where does Forge LLM inference physically run, and in which region(s)? Does it follow the host site's data residency location, or can cross-region inference occur? If so, in which regions?
2. **Retention.** Are prompts and completions retained after a request completes? If so, for how long, by whom (Atlassian, Amazon Bedrock, the model provider), and for what purposes (abuse monitoring, debugging, moderation)?
3. **Training.** Is prompt or completion content used to train or fine-tune any model, by Atlassian, AWS or the model provider?
4. **Sub-processors.** Can Amazon Bedrock or the model provider access app content, and are they listed as sub-processors for Forge LLMs? Where is that list published?
5. **Marketplace terms.** Which data-handling terms apply to Marketplace apps that use Forge LLMs (DPA coverage, the Runs on Atlassian commitments, what we may state in our privacy and security disclosures), and what must partners disclose to customers?

A link to an authoritative policy page would be ideal if one exists.

Thank you.

---

**Reply log:** _(none yet)_
