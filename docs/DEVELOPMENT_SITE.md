# Create and verify the Forge demo development site

The user has selected **contextguard-dev.atlassian.net** as ContextGuard's development installation target and confirmed Forge login. Deployment and installation are not yet verified. Stop for account/terms decisions and installation approval. Do not paste tokens into chat.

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

## 4. Register the app — user account/terms decision

```sh
npm run forge:register
```

This registers `contextguard` and replaces the marked sentinel ID in `manifest.yml` with a real app ID. Choose the intended developer space or personal app interactively if prompted, and review any terms. Do not rerun registration once the real app is established; repeated registration creates a different app identity.

## 5. Validate and deploy the development environment

After the preceding decisions are approved:

```sh
npm run check
npm run forge:lint
npm run forge:deploy
```

Record actual results in `IMPLEMENTATION_STATUS.md`. Deployment uploads the code to Forge but does not create a site or install the app.

## 6. Install — explicit approval required

Review the app's only requested scope, `read:jira-work`, then approve installation before executing:

```sh
npm run forge:install
```

The script explicitly targets `contextguard-dev.atlassian.net` using `--site`, the development environment, and Jira. It does not use automatic demo-site selection. Do not combine `--demo-site` with `--site`. Do not use `--non-interactive` or automatically accept consent during this setup. Selecting the target does not by itself record installation approval or prove installation succeeded.

## 7. Verify Phase 1 on the actual site

- [ ] Deployment succeeds with the registered ID.
- [ ] Installation succeeds in the development environment on the real demo site.
- [ ] Open a Jira software project and find ContextGuard in the project's app navigation.
- [ ] The page loads without browser console errors and the backend returns releases.
- [ ] Select a fix version and compare the issue keys/statuses/owners against Jira.
- [ ] Select an epic and verify its root and immediate project children.
- [ ] Open an issue using its key in the table.
- [ ] Refresh issues and the release list.
- [ ] Verify an empty release, pagination where available, and a user without appropriate access.
- [ ] Confirm inaccessible issues are absent and no secrets appear in assets or logs.

If the seeded project has no usable release, manually add a version/epic and assign a test issue in Jira. Do not claim local fixtures were installed into the site. Only mark Phase 1 complete after these checks; then start Phase 2.
