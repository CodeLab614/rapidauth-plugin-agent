# RapidAuth plugin starter instructions

## First step for a new plugin

In a repository created from this template, open [`plugin.json`](plugin.json)
and replace `starter` in `id` with the plugin's stable ID before adapting the
example or testing installation. Start the ID with a lowercase letter. Use
lowercase letters and digits, with single hyphens between groups if needed.

Use the same ID in the RapidAuth source catalog and in installation commands.
RapidAuth installs the code under `plugins/<id>/` and mounts the example
dashboard page at `/dashboard/extensions/<id>`. For example, the Organizations
plugin uses `organizations` as its ID.

## Second step for a new plugin

Update [`README.md`](README.md) with the plugin's name, what it currently
contributes, and how to try it. Use the ID from `plugin.json` in the dashboard
route, installation commands, and test path. Match the version in the local
tag and installation commands to the version declared in `plugin.json`.

## Verify from a RapidAuth host

Use the [local test procedure](README.md#test-from-a-rapidauth-host) on a
compatible RapidAuth checkout. Set the plugin version and `coreRange` in
`plugin.json`: set `since` to the first RapidAuth release that provides what
the plugin uses and `before` to the next major version (such as `3.0.0`),
because RapidAuth only adds plugin extension points within a major version.
Run the installed plugin's own tests, TypeScript, lint and any applicable
integration checks. For Prisma contributions, verify deployment on an empty
database and on a database with the prior plugin schema when an upgrade path
exists.

A Better Auth factory is loaded by the generated plugin registry when the
host resolves navigation or configures authentication. Keep database
initialization and queries inside the actions, endpoints or hooks that use
them. A write split across Prisma and Better Auth must use the same database
transaction when the operation must succeed or roll back as a unit.

## Provide a live RapidAuth preview

For each plugin milestone ready for developer review, prepare a working
local RapidAuth checkout with that exact plugin revision installed through
the host's plugin CLI. Verify the contributed route or workflow after signing
in as the intended test role. Use local test data and a local inbox when the
flow sends email.

Leave the prepared checkout available and provide one foreground start
command, the local URL and menu path, the test account and role, how to get
its password, and the first action that demonstrates the change. Include the
location of the installed code, the plugin revision, and how to stop every
service started for the preview. Shut down the services you used to verify
the preview so the developer can start it in their own terminal.

Follow the [live review procedure](docs/vista-local.md). If multiple plugins
are being developed at once, use a separate checkout, test database and free
ports for each preview.

## Contribute actions and views only when they fit

When a plugin adds server actions that can be used outside their forms, it
should contribute `actions` descriptors following the
[RapidAuth guide](https://github.com/CodeLab614/rapidauth/blob/main/docs/en/21-plugin-development.md#contribute-actions-for-agents).
Reuse the schema and the roles of each action, and never expose credentials,
two-factor steps or deleting one's own account. A descriptor does not grant
permissions, so keep the session and role checks inside the action.

Contribute a `dashboardView` only in a plugin whose purpose is to replace the
dashboard. It replaces the dashboard for every user it is active for, so the
starter keeps it out. See
[the guide](https://github.com/CodeLab614/rapidauth/blob/main/docs/en/21-plugin-development.md#offer-an-alternative-dashboard-view)
and always offer a way back to the dashboard.

## Keep the shared templates current

When plugin work reveals a reusable setup or verification step, update
[the plugin template](https://github.com/CodeLab614/rapidauth-plugin-template)
with the example or instructions. Put changes to the installer, generated
files, host hooks or host authoring guide in
[the RapidAuth template](https://github.com/CodeLab614/rapidauth). Follow each
repo's review workflow and link the change so people working on other plugins
can apply it. Plugin-specific behavior belongs in that plugin's repository.

GitHub copies the template when a plugin repo is created. For a plugin
already in development, review the current template on GitHub and apply the
relevant changes to the plugin's own files.
