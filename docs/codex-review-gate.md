# Codex Code Review and auto-merge

The required commit status is **Codex Code Review / current commit**, in addition to Jev CI. The workflow reads the official Codex bot summary and only publishes success for a completed, explicitly clean **Code Review** on the full current commit SHA. Missing, outdated, unrecognized, or in-progress reviews stay pending. Any Code Review finding blocks the check. It does not certify the independent Security Review. Reactions and manually written comments cannot clear it.

The default GitHub Actions token is read-only. Only the dedicated private GitHub App can publish the required status; restrict its installation to this repository, with Commit statuses: Read and write, no webhook, and no other write permissions. Store its signing key only as an Actions environment secret named JEV_REVIEW_APP_PRIVATE_KEY and its App ID as the environment variable JEV_REVIEW_APP_ID in codex-review-publisher. Under Deployment branches and tags, allow exactly the branch main and no tags. Never put the key in repository-level secrets, application code, or logs.

The job additionally requires refs/heads/main, checks out the trusted main branch, and does not execute or install pull request code. It requests a short-lived token for this repository and revokes it on job completion. The Codex summary format is an adapter for observed output; if the format changes, the gate will not pass until the adapter is updated.

Only PRs originally targeting `main`, with no base-branch change in their GitHub timeline, are eligible. Open a fresh PR targeting `main` if the base changed. The reviewed head must include current `main`; the job rechecks the timeline and `main` before publishing success. GitHub commit statuses are attached to a SHA, not a PR. Enable **Require branches to be up to date before merging** in the `main` ruleset to prevent GitHub from merging after the base advances on the strength of an earlier status. Update the branch and wait for Codex to review the new head.

Before requiring the status, dispatch the workflow on main for a test PR and verify the exact SHA and the dedicated App as the source. Select that specific App as the expected status source in the ruleset; do not select Any source or GitHub Actions. Keep the current CI requirement and no bypass. Only then enable repository auto-merge, with opt-in per PR.

To request a review automatically for every branch update, set the Codex review trigger to Every push. Wait for the required status on the new commit before enabling auto-merge.

When validating a new review, compare the status with the latest commit SHA. A green status on an earlier commit does not cover the updated pull request.
