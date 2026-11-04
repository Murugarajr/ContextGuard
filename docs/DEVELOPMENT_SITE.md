# Create and verify the Forge demo development site

The user selected **contextguard-dev.atlassian.net** as ContextGuard's development installation target and completed Forge login, Developer Space creation, terms acceptance, and app registration. The development deployment succeeded as Forge app version **2.0.0** on 2026-11-04, followed by an explicitly approved installation with only `read:jira-work`. Forge readback confirms the development installation is `Up-to-date`. The user subsequently verified navigation, page rendering with the Dev badge, and the empty state in Atlas Payments (PAY). Release selection, live issue retrieval, and independent backend request success remain pending. Do not paste tokens into chat.

The workflow below follows Atlassian's [demo development-site guide](https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/), [`site provision` reference](https://developer.atlassian.com/platform/forge/cli-reference/site-provision/), [getting-started guide](https://developer.atlassian.com/platform/forge/getting-started/), and [`register` reference](https://developer.atlassian.com/platform/forge/cli-reference/register/), checked on 2026-11-03.

## 1. Prepare the local CLI

```sh
cd /Users/ohm/Documents/projects/sbox/ContextGuard
source .venv/bin/activate
node --version
npm exec forge -- --version
npm exec forge -- site --help
npm exec forge -- install --help
```

The project now uses Forge CLI 15.0.0, and Node.js 24.22.2 is available through nvm. Run `nvm use 24` before the commands above. CLI 15 requires Node.js 22.23.4+ or 24.22.1+ (its package also permits newer supported majors). For a fresh setup that needs a CLI update:

```sh
source .venv/bin/activate
npm install --save-dev @forge/cli@latest
npm exec forge -- --version
npm exec forge -- site --help
```

Keep the updated lockfile. Follow the current documentation if requirements change. Installing a newer Forge CLI without its required Node version is not a supported workaround.

## 2. Authenticate — user action required

Completed for this checkout. The instructions below are for a new CLI login; an already authenticated session does not need to repeat them.

Create or sign in to your Atlassian account. Follow the [Forge token instructions](https://developer.atlassian.com/platform/forge/getting-started/#log-in-with-an-atlassian-api-scoped-token) and enter the credentials directly in the CLI:

```sh
npm exec forge -- login
```

Choose your own analytics preference. Do not pass an API token as a command-line argument or store it in the app. The assistant should stop here until you confirm authentication is complete.

## 3. Use the selected development site

The installation target is **contextguard-dev.atlassian.net**, supplied by the user on 2026-11-04. No new site is needed for this setup. The following provisioning command is retained for reference when creating a different demo environment:

```sh
npm exec forge -- site provision
```

The CLI requests a demo site, or returns your existing active demo site. Use the actual site URL returned by Atlassian. The site comes with seeded Jira, Confluence, Jira Service Management, and Rovo data. The guide states that it is active for 90 days by default. If provisioning continues, rerun the same command to check its state. If the pool is full, retry later; no replacement URL should be invented.

## 4. App registration — completed

The user registered `contextguard` in the **ContextGuard Development** Developer Space and accepted the displayed terms. The registered app ID is `ec18e41f-f0a3-47ca-82c7-2c149df539f0`, persisted in `manifest.yml`. Do not rerun registration for this app. The command below is retained only as a reference when intentionally creating a separate app:

```sh
npm run forge:register
```

Registration creates a new app identity and updates the manifest. Repeating it for the current checkout would disconnect this checkout from its existing app identity.

## 5. Validate and deploy the development environment

Completed on 2026-11-04: `npm run check` passes with 43 tests, Forge lint reports no issues, and development deployment succeeded as version **2.0.0**. The first packaging attempt exposed `noEmit: true` in the root TypeScript config; this was corrected while preserving `tsc --noEmit` for local type checks. The commands below can be used for subsequent development changes:

After the preceding decisions are approved:

```sh
npm run check
npm run forge:lint
npm run forge:deploy
```

Record actual results in `IMPLEMENTATION_STATUS.md`. Deployment uploads the code to Forge but does not create a site or install the app.

## 6. Installation — completed with explicit approval

Completed on 2026-11-04 with explicit user approval for the currently deployed development build, the exact target site, and only `read:jira-work`. The command below records the installation workflow; do not repeat it for this completed installation:

```sh
npm run forge:install
```

The script explicitly targets `contextguard-dev.atlassian.net` using `--site`, the development environment, and Jira. It does not use automatic demo-site selection. Do not combine `--demo-site` with `--site`. Consent was accepted only for the approved `read:jira-work` scope. Pause for user approval if any additional permissions are required.

The CLI reported installation success. `forge install list --json` confirmed installation ID `4fa8fd7c-25c8-4f4a-94b2-57f6bf30f0c3`, environment `development`, product `Jira`, major version `2 (Latest)`, and status `Up-to-date`. The CLI's production-site warning referred to the tenant; the Forge environment remained development. No staging or production Forge installation was performed.

## 7. Verify Phase 1 on the actual site

- [x] Deployment succeeds with the registered ID (development version 2.0.0).
- [x] Installation succeeds in the development environment on `contextguard-dev.atlassian.net`; Forge readback confirms it is up to date.
- [x] Open Atlas Payments (PAY) and find ContextGuard in the project's app navigation (user's manual browser report).
- [x] The ContextGuard page renders with the Dev badge and the "No releases found" empty state (user's manual browser report).
- [ ] Independently verify successful backend requests and absence of browser console errors; the screenshot/manual rendering observation does not establish these.
- [ ] Select a fix version and compare the issue keys/statuses/owners against Jira.
- [ ] Select an epic and verify its root and immediate project children.
- [ ] Open an issue using its key in the table.
- [ ] Refresh issues and the release list.
- [ ] Verify an empty release, pagination where available, and a user without appropriate access.
- [ ] Confirm inaccessible issues are absent and no secrets appear in assets or logs.

At installation time, automated browser checks were blocked: the browser inventory was empty, the in-app browser was unavailable, and the user chose to stop after installation. The later manual browser report verifies only the checked items above. Release selection, issue retrieval, and independent backend request success remain pending. A read-only development log query at installation time returned no entries and does not prove runtime success.

The user subsequently requested instructions to manually create one unreleased version and two issues. Follow [PHASE1_MANUAL_DATA.md](PHASE1_MANUAL_DATA.md), confirming PAY's actual create metadata first. The assistant must not create or change Jira data automatically, change scopes, or modify Jira settings. Do not claim local fixtures were installed into the site. Only mark Phase 1 complete after the remaining live checks pass; then start Phase 2.
