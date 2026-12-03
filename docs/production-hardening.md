# Production hardening checklist

This document separates repository changes from account-level controls. Do not claim an account-level control is active until it is verified in the provider dashboard.

## Repository controls

- Keep application and Worker changes in pull requests.
- Run the Svelte quality gates and Worker security tests before merging.
- Run Lighthouse against both desktop and mobile profiles after a production deployment.
- Retain both Lighthouse JSON reports as workflow artifacts for regression comparison.
- Never change poster-card click destinations as part of infrastructure hardening.

## GitHub branch protection

Configure a repository Ruleset for the default branch in **Settings → Rules → Rulesets**:

1. Target the default branch.
2. Require a pull request before merging for application and infrastructure changes.
3. Require the **Svelte archive quality gates** workflow check.
4. Require the **Build synopsis catalog** check when synopsis data changes, if the check is exposed for that path.
5. Block force pushes and branch deletion.
6. Do not require approving reviews if the repository is maintained by one person; that can make the repository impossible to merge without another reviewer.
7. Preserve the existing automated data-refresh and generated-site publishing flow. First verify that its GitHub Actions identity can satisfy the ruleset or use a narrowly scoped bypass actor for only the generated-data/publish automation. Never grant broad bypass to all GitHub Actions.

The current repository automation writes scheduled data updates and generated build output. Enabling a blanket PR-only rule without accommodating those workflows can silently stop ratings refreshes or deployments. Verify one scheduled refresh and one deployment after enabling the ruleset.

## Cloudflare Worker controls

The Worker source is `cinema-proxy-worker.js`, and the live endpoint is configured in `assets/data/worker-config.json`.

Before moving traffic to a Custom Domain:

1. Add a Custom Domain to a DNS zone controlled by the account.
2. Verify image transformation and original-image fallback through that domain.
3. Configure a Cloudflare Rate Limiting rule for the dedicated hostname and `/image` path. Start conservatively (the existing operational guide suggests 60 requests per 10 seconds) and tune from observed traffic.
4. Only then update `assets/data/worker-config.json` and deploy the site.
5. Set `workers_dev: false` only after the custom domain and production build have both been verified.

Do not add a guessed domain, turn off `workers.dev`, or deploy a Worker without the account's real domain and deployment credentials.

## Worker deployment automation

A GitHub Actions deployment requires a Cloudflare API token with only the required Worker deployment permissions and the correct account identifier. Store them as repository or environment secrets (for example `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`). Never commit tokens or put them in workflow logs.

After the account owner adds and verifies those secrets, a dedicated workflow can run Wrangler with the repository's `wrangler.jsonc`. Until then, the live canary verifies the deployed endpoint but does not prove that the repository source has been deployed.

## Acceptance checks

- `npm test`
- `npm run test:browser`
- `node scripts/worker-live-smoke.mjs`
- Desktop and mobile Lighthouse reports both complete successfully.
- A scheduled ratings refresh still succeeds.
- GitHub Pages publishes the generated output.
- Existing poster destinations and archive navigation remain unchanged.
