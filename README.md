# RapidAuth starter plugin

Use this directory as the root of a RapidAuth plugin repository. It
contributes a dashboard page and a navigation label in English and Spanish.

## First step after using this template

In your new repository, open [`plugin.json`](plugin.json) and replace the `id`
value `starter` with your plugin's stable ID. For example, the Organizations
plugin uses `organizations`. See [the plugin ID rules](AGENTS.md#first-step-for-a-new-plugin).

## Second step after using this template

Update the new repository's README with the plugin's name and what it
contributes. Use the new ID in the dashboard route, installation commands,
and test path. See [the README checklist](AGENTS.md#second-step-for-a-new-plugin).

| File | Purpose |
| --- | --- |
| [`plugin.json`](plugin.json) | Plugin ID, version, compatible releases and contributions |
| [`src/page.tsx`](src/page.tsx) | Page rendered at `/dashboard/extensions/starter` when the plugin is installed |
| [`messages/en.json`](messages/en.json) and [`messages/es.json`](messages/es.json) | Localized navigation and page titles |
| [`src/page.test.tsx`](src/page.test.tsx) | Vitest check for both page titles in a RapidAuth host |

After updating the README, confirm `coreRange` in `plugin.json` and update
both message catalogs. The starter declares `0.1.0` for RapidAuth `2.11.0`
through `2.x` (`before: "3.0.0"`). Within a major version, RapidAuth only adds
plugin extension points without breaking existing ones, so set `since` to the
release that introduces what the plugin uses and `before` to the next major
version (`3.0.0`). Review the license before publishing. The release tag must
match the manifest version, such as `v0.1.0` for `0.1.0`.

## Test from a RapidAuth host

Use a disposable plugin clone and a compatible RapidAuth checkout. The
[RapidAuth development guide](https://github.com/CodeLab614/rapidauth/blob/main/docs/en/21-plugin-development.md)
explains how to initialize the host and publish the plugin.
[Guía en español](https://github.com/CodeLab614/rapidauth/blob/main/docs/es/21-desarrollo-de-plugins.md)

1. Commit the revision you want to test and tag that commit locally in the
   disposable plugin clone. Use the version declared in `plugin.json`.

   ```bash
   git tag v0.1.0
   git show v0.1.0:plugin.json
   ```

2. In the disposable RapidAuth checkout, add the plugin's ID to
   `scripts/plugins/official-sources.json`. Use the absolute `file://` URL of
   the tagged clone and keep the other catalog entries. For example, map
   `"starter"` to `"file:///absolute/path/to/plugin-clone"`.
3. From that checkout, preview the installation, apply it and install the
   resulting dependencies. Replace `starter` and `0.1.0` with your plugin's
   ID and version.

   ```bash
   bun run plugin:install starter@0.1.0 --dry-run
   bun run plugin:install starter@0.1.0
   bun install
   bun run test plugins/starter
   bun run typecheck
   bun run lint
   ```

4. Check the installed version and commit in `.setup/plugins.lock.json`.
   Open the contributed route with a test account. The starter mounts at
   `/dashboard/extensions/starter`. For plugins with their own data, point
   the host at a disposable database and run `bun run db:deploy`. If you
   support an upgrade from a previous plugin version, repeat the deployment
   with a database that has the previous schema and representative records.

Some host tests exercise a pristine template and assume the plugin registry
is empty. If those tests fail in the installed checkout, compare the same
tests on a clean checkout of the same host commit and record the result
alongside the plugin-specific checks.

## Optional contributions for agents and alternative views

The starter does not enable these contributions on purpose. A plugin can
declare `actions` descriptors so a consumer such as an agent can offer its
server actions, and a `dashboardView` that replaces the dashboard shell.
An active `dashboardView` would replace the dashboard for every plugin created
from this template, so add it only when that is the purpose of your plugin.
Both need `coreRange.since` set to `2.12.0` or later (with `before` at `3.0.0`).

- Actions for agents · [English](https://github.com/CodeLab614/rapidauth/blob/main/docs/en/21-plugin-development.md#contribute-actions-for-agents) · [Español](https://github.com/CodeLab614/rapidauth/blob/main/docs/es/21-desarrollo-de-plugins.md#aportar-acciones-para-agentes)
- Alternative dashboard view · [English](https://github.com/CodeLab614/rapidauth/blob/main/docs/en/21-plugin-development.md#offer-an-alternative-dashboard-view) · [Español](https://github.com/CodeLab614/rapidauth/blob/main/docs/es/21-desarrollo-de-plugins.md#ofrecer-una-vista-alternativa-del-panel)

## Review the plugin live

For developer review, use a prepared local RapidAuth checkout with the
current plugin revision installed. Run the supplied start command in your
terminal and open the exact URL from the handoff. It includes a test
account and role, a first interaction to try, and the path to the installed
code under `plugins/<id>/`.

The walkthrough covers unpublished revisions, isolated databases and email,
and what the developer needs to start and stop a live preview.
[Ver un plugin en RapidAuth en local](docs/vista-local.md)

## Apply improvements to an existing plugin

GitHub creates a copy of the starter when you use the template. To pick up
later improvements, fetch and review the current files from your plugin
repository. Fetching updates `FETCH_HEAD` and leaves your files in place.

```bash
git fetch https://github.com/CodeLab614/rapidauth-plugin-template.git main
git diff HEAD FETCH_HEAD -- AGENTS.md README.md plugin.json docs/vista-local.md
```

Apply the reusable instructions and examples while keeping your plugin's ID,
version and contributions.
