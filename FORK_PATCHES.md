# Kovalio fork patches

Kovalio is a fork of [oblien/openship](https://github.com/oblien/openship) <!-- brand-guard:keep -->.
This file lists every change the fork makes to upstream-owned code, and the fork
test that proves it still holds after an upstream sync.

## How syncs work

- **Every Sunday**, [upstream-sync.yml](.github/workflows/upstream-sync.yml) merges
  upstream into `sync/upstream` and opens a PR into `develop`. It skips the run while a sync PR is
  still open.
- **Branding is factored out of the merge.** The [merge driver](scripts/brand-merge-driver.mjs)
  applies the overlay to upstream's side first, so only real changes are compared.
- **A conflict means a fork change overlaps an upstream change.** The sync stops and
  opens an issue. Nothing picks a winner automatically. Resolve it locally:
  `bash scripts/sync-upstream.sh`, decide each conflict, then commit and push.
- **The required Fork guard check** ([fork-guard.yml](.github/workflows/fork-guard.yml))
  runs on every PR. It fails if branding regressed, the sync tooling broke, or a
  fork patch below was undone.

## Adding a patch

1. Make the change in upstream-owned code.
2. Add a `*.fork.test.ts` file next to it that fails without the change. Fork test
   files exist only in the fork, so upstream never edits or deletes them.
3. Add a row below.
4. Consider proposing the fix upstream, so the patch can eventually be dropped.

## Patches

| Patch | Upstream-owned file | Fork test |
|---|---|---|
| Brand overlay: Kovalio names, domains, `ghcr.io/nextrium` images, encoded sources | all files | `scripts/test/rebrand.test.mjs`, Fork guard branding check |
| `wrapText` keeps backtick-quoted commands whole | `packages/core/src/utils.ts` | `packages/core/src/utils.fork.test.ts` |
| Retired WordPress and Odoo recipes: accept the Kovalio-branded recipe hash in `replacesBuilds` | `packages/core/src/apps/catalog/{wordpress,odoo}.json`, `catalog.json` | `scripts/catalog-image-repair.fork.test.ts` |
| ReDoS: trailing-run regexes (`/\/+$/`, `\|\/+$/`, `/\.+$/`, `/-+$/`, `\|-+$/`, `/[ \t]+#+$/`) rewritten with a lookbehind, by the overlay (`hardenText`) | ~80 files | overlay `--check` in Fork guard, `packages/core/src/security.fork.test.ts` |
| ReDoS: `render.yaml` and `railway.toml` field parsers (`prefix\s*(.+)$`) use `matchTrailingField` | `packages/core/src/metadata/render.ts`, `railway.ts` | `packages/core/src/linear-match.fork.test.ts`, `security.fork.test.ts` |
| ReDoS: Gemfile `ruby(...)` call parser uses `matchParenthesizedCall` | `packages/core/src/languages/ruby.ts` | `packages/core/src/linear-match.fork.test.ts` |
| ReDoS: build-cache target scan uses `cacheMountTargets` (since v0.9.3) | `packages/adapters/src/runtime/docker-build-plan.ts` | `packages/adapters/src/runtime/cache-mount-targets.fork.test.ts` |
| ReDoS: email checks bounded to 254 characters (public waitlist, ACME email) | `apps/dashboard/src/app/api/cloud-waitlist/route.ts`, `packages/adapters/src/infra/nginx.ts` | `apps/dashboard/src/security.fork.test.ts` |
| Session ids use `randomUUID()` instead of 6 `Math.random` characters | `edge-consent-session.ts`, `setup-session.ts`, `server-container-session.ts` | `apps/api/src/security.fork.test.ts` |
| DMARC XML entities decode once (no `&amp;lt;` → `<`) | `apps/api/src/modules/mail/dmarc/xml-parser.ts` | `apps/api/src/security.fork.test.ts` |
| CLI installer passes paths to PowerShell and the app launch without shell re-parsing | `apps/cli/src/commands/install.ts` | manual (Windows path with `'`, `[`, `&`; see docs/codeql-triage.md) |
| Dashboard `settings` untranslated baseline +1 (Arabic "Kovalio Cloud" label) | `apps/dashboard/src/i18n/i18n-parity.test.ts` | the parity test itself |
| Server installs refuse to boot on `.env.example`'s placeholder `BETTER_AUTH_SECRET` / `INTERNAL_TOKEN` | `packages/platform/src/engine/config/env.ts` (+ fork-only `placeholder-secrets.ts`) | `packages/platform/src/engine/config/placeholder-secrets.fork.test.ts` |
| Self-hosted GitHub App manifest: `state` on the form action, no query string in `redirect_url` (GitHub rejected it: "redirect_url must be a valid URL"); callback detects the manifest flow from `code` | `packages/platform/src/engine/modules/github/github-source.service.ts`, `apps/dashboard/src/app/auth/callback/github-app/page.tsx`, `apps/api/src/modules/github/github-source.service.test.ts` (+ fork-only `apps/dashboard/src/lib/github-app-callback.ts`) | `apps/api/src/modules/github/github-manifest.fork.test.ts`, `apps/dashboard/src/lib/github-app-callback.fork.test.ts` |
| A deploy with no route defaults a free subdomain only on the SaaS or when Cloud is connected (CLI/SDK folder deploys failed on self-hosted with a Cloud-required error) | `packages/platform/src/engine/modules/deployments/build.service.ts`, `apps/api/test/modules/deployments/build.service.test.ts` (+ fork-only `free-endpoint-default.ts`) | `packages/platform/src/engine/lib/free-endpoint-default.fork.test.ts` |
| Managed-image builds (edge, mail) run through the elevated executor on a non-root sudo login (`docker build` hit "permission denied ... docker.sock") | `packages/platform/src/engine/lib/deliver-managed-image.ts` (+ fork-only `managed-image-executor.ts`) | `packages/platform/src/engine/lib/managed-image-executor.fork.test.ts` |
| Raw Compose self-host: the strict edge inventory proves the edge over the Docker socket when the api container has no Docker CLI and no host channel (every deploy failed: "neither Docker nor bare OpenResty inventory is available") | `packages/adapters/src/system/proxy/import/nginx.ts` (+ fork-only `compose-edge-inventory.ts`) | `packages/adapters/src/system/proxy/import/compose-edge-inventory.fork.test.ts` |
| Shared-hosting mode (`KOVALIO_SHARED_HOSTING`, off by default): projects are limited to containers, their own volumes and namespaces, and ports behind the edge; no host processes, server folders, private rewrite targets, private backup or GitHub API targets, self-declared external ingress, or claim on the dashboard's hostname | `packages/adapters/src/runtime/{docker,bare,local-build}.ts`, `packages/adapters/src/infra/vercel-routing.ts`, `packages/platform/src/engine/modules/deployments/compose/deploy.service.ts`, `packages/platform/src/engine/modules/{backup-destinations/destination.service,github/github.app-client,domains/domain.service}.ts`, `packages/platform/src/engine/lib/custom-domain-guard.ts` (+ fork-only `shared-hosting.ts`, `hostname-claims.ts`, `reserved-hostname.ts`) | `packages/adapters/src/runtime/shared-hosting.fork.test.ts`, `packages/platform/src/engine/lib/control-plane-host.fork.test.ts` |
| Rewrites never target link-local addresses; the edge's loopback management API answers only direct loopback callers | `packages/adapters/src/infra/vercel-routing.ts`, `packages/adapters/src/infra/openresty-lua.ts`, generated `apps/edge/nginx.conf` | `packages/adapters/src/runtime/shared-hosting.fork.test.ts` |
| Published static files may not link outside their own directory | `packages/adapters/src/runtime/docker.ts` (+ fork-only `static-symlinks.ts`) | `packages/adapters/src/runtime/shared-hosting.fork.test.ts` |
| The control plane's folders, local builds, SSH identity and GitHub login belong to the organization that owns the box | `packages/platform/src/engine/modules/projects/{project,project-local}.operations.ts`, `deployments/{build.operations,build-pipeline}.ts`, `system/{server,server-check}.operations.ts`, `migration/migration-sources.ts`, `github/{github-instance-access,clone-auth}.ts`, `apps/api/src/modules/migration/migration.controller.ts` (+ fork-only `lib/control-plane-host.ts`); operator tests stub it through `apps/api/test/helpers/owns-control-plane-host.ts` | `packages/platform/src/engine/lib/control-plane-host.fork.test.ts` |
| A GitHub delivery acts only on the organization whose secret signed it | `apps/api/src/modules/github/{github.webhook,webhook-push,webhook-check-run}.ts`, `packages/platform/src/engine/modules/{actions/triggers,projects/pull-request-previews,webhooks/webhook.types}.ts`, `github.webhook.custom-source.test.ts`, `webhook-redelivery.test.ts` (+ fork-only `webhook-tenant-scope.ts`) | `apps/api/src/modules/github/webhook-tenant-scope.fork.test.ts` |
| Session cookies carry `Secure` when the public URL is https (cookie name unchanged) | `packages/platform/src/engine/lib/auth.ts` (+ fork-only `cookie-security.ts`) | `packages/platform/src/engine/lib/cookie-security.fork.test.ts` |
| Bare deploys create their host directories through the executor (failed for a non-root sudo login) | `packages/adapters/src/runtime/bare.ts` (+ fork-only `bare-host-dirs.ts`) | `packages/adapters/src/runtime/bare-host-dirs.fork.test.ts` |
| App containers get a process ceiling (`KOVALIO_CONTAINER_PIDS_LIMIT`, default 4096) | `packages/adapters/src/runtime/docker.ts` (+ fork-only `container-pids-limit.ts`) | `packages/adapters/src/runtime/container-pids-limit.fork.test.ts` |
| A new install on an https domain publishes the API and dashboard on loopback only | `apps/cli/src/lib/compose.ts`, `apps/cli/test/unit/compose-env-preserve.test.ts` (+ fork-only `bind-default.ts`) | `apps/cli/test/unit/bind-default.fork.test.ts` |
| The zero-auth boot alarm fires only when zero-auth can actually be reached (it fired on every new install) | `apps/api/src/server.ts` | `apps/api/src/zero-auth-banner.fork.test.ts` |
| A restricted member can list projects and deployments; each list holds only what they were granted (they got 404 and could not find their own project) | `packages/platform/src/authorization.ts`, `packages/platform/src/deployment-resources.ts`, `packages/platform/src/engine/modules/deployments/deployment.service.ts`, `packages/db/src/repos/deployment.repo.ts` | `apps/api/test/modules/permissions/restricted-lists.fork.test.ts` |
| The source installer brings its own Go toolchain (it failed on every clean server) | `scripts/install-source.sh` | manual (clean Ubuntu 24.04) |
| A folder deploy honours `--name` and applies the `domains` of `kovalio.json` to a new project (both were silently dropped) | `packages/sdk/src/source-workflow.ts` | `packages/sdk/test/source-workflow.fork.test.ts` |
| On a shared server every release is watched at startup: a crash loop fails the deploy instead of replacing a working app and reporting success | `packages/platform/src/engine/modules/deployments/{readiness-gate,build-pipeline}.ts`, `packages/adapters/package.json`, `packages/platform/src/engine/modules/deployments/compose/deploy.service.ts` | `apps/api/test/modules/deployments/shared-hosting-startup-gate.fork.test.ts` |
| A restricted member no longer gets a GitHub error toast on every dashboard page | `apps/dashboard/src/context/GitHubContext.tsx` | `apps/dashboard/src/context/GitHubContext.fork.test.tsx` |
| An area closed to a role says so, instead of `server '*' not found` | `packages/core/src/errors.ts` | `packages/core/src/errors.fork.test.ts` |
| Convex images moved to `ghcr.io/convex`; Mindwire is not offered while its images are private (both installs failed at pull) | `packages/core/src/apps/catalog/{convex,mindwire}.json`, `catalog.json` | `packages/core/src/apps/catalog-registry.fork.test.ts` |
| Stopping a native app works where `sh` is dash (Debian, Ubuntu): the signal was rejected, so the app kept running and holding its port | `packages/adapters/src/runtime/supervisor/nohup.ts` | `packages/adapters/src/runtime/supervisor/nohup-dash.fork.test.ts` |
| With shared hosting on, each customer container has a memory and CPU ceiling | `packages/adapters/src/runtime/docker.ts`, `.env.example` | `packages/adapters/src/runtime/shared-hosting-limits.fork.test.ts` |
| Guide for hosting customers on one server, and the scripts that prepare it and back up the panel | `apps/web/content/docs/guides/{hosting-customers.mdx,meta.json}`, `scripts/harden-host.sh`, `scripts/backup-panel.sh` | manual (Ubuntu 24.04 VM) |
| Running `kovalio up` again provisions the dashboard route and certificate (it failed with "Host port 3001 is already reserved") | `apps/api/src/lib/startup/self-deploy.ts` | `apps/api/src/lib/startup/self-deploy-relink.fork.test.ts` |
| Redeploying an uploaded folder whose files are gone says what to do (it failed with a raw `tar` error) | `packages/platform/src/engine/modules/deployments/build.service.ts` | `packages/platform/src/engine/lib/uploaded-source.fork.test.ts` |
