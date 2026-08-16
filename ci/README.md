# CI pipeline (activation required)

`github-actions-ci.yml` is the project's GitHub Actions pipeline. It lives here
instead of `.github/workflows/` because the automation account that produced
this branch does not hold the GitHub `workflows` permission, so any push that
touched `.github/workflows/` was rejected outright:

```
refusing to allow a GitHub App to create or update workflow
`.github/workflows/ci.yml` without `workflows` permission
```

Keeping the file here means the pipeline definition ships with the branch and is
reviewable in the PR; it simply is not live until a human enables it.

## Activate

```bash
mkdir -p .github/workflows
git mv ci/github-actions-ci.yml .github/workflows/ci.yml
git commit -m "ci: activate the GitHub Actions pipeline"
git push
```

## What it runs

Two jobs on push and pull request:

- **quality** — `npm run typecheck`, `npm run lint`, `npm run build`
- **test** — boots a `postgres:16` service, applies migrations, runs `npm test`
  (10 suites, including the API authorization regressions)

Note that `lint` is a real gate: the jsx-a11y rules are set to `error`, so an
accessibility regression fails the build rather than printing a warning.

This pipeline has never executed on GitHub. Every check in it was instead run
locally against a live Postgres instance and a production build, all green.
