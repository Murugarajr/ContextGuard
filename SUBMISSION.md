# ContextGuard submission preparation

**Status:** Local Phase 1 foundation verified. Cloud acceptance remains pending. This is not a submission-ready MVP and has not been deployed or installed.

ContextGuard is intended for release managers, engineering leads, product managers, and QA leads who need an evidence-backed release decision across work, decisions, code, and dependencies.

| Capability            | Implementation status                                                                |
| --------------------- | ------------------------------------------------------------------------------------ |
| Forge                 | Custom UI Jira project page, resolvers, invoking-user Jira reads, read-only manifest |
| Release selection     | Fix version and epic, paginated issue list                                           |
| Rovo                  | Planned Phase 5; not implemented                                                     |
| MCP                   | Three read tools planned Phase 6; not implemented                                    |
| Teamwork Graph        | Planned Phase 2; not implemented                                                     |
| Risk and confidence   | Planned Phase 3; not implemented                                                     |
| Decision drift        | Planned Phase 4; not implemented                                                     |
| Safe checklist writes | Planned Phase 5; not implemented                                                     |

The MVP target and roadmap are documented in `docs/implementation_plan.md`. Current evidence is limited to the checks recorded in `IMPLEMENTATION_STATUS.md`.

Demo instructions: follow `docs/DEVELOPMENT_SITE.md`, approve installation, open ContextGuard in a project, choose a fix version or epic, and compare the issues with Jira. A full Atlas Payments v4.2 demonstration, public demo video, screenshots, installation link, and judge access instructions remain TODO for the later phases.

Judge evaluation notes: Phase 1 establishes the Forge/UI/API foundation only. Do not evaluate it as a completed release-confidence agent. The differentiating risk, drift, Rovo, MCP, and graph workflows remain pending.
