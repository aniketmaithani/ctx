---
id: D-0008
title: Derive npm dist-tag from package version in the publish workflow
summary: The release workflow computes the npm dist-tag from `package.json` version versus the registry's `latest`, not from the GitHub release target branch.
type: decision
status: inferred
confidence: high
origin: deliberate
kind: process
affects: [".github/workflows/npm-publish.yml"]
decided: unknown
recorded: 2026-12-20
---
# D-0008: Derive npm dist-tag from package version in the publish workflow

## Decision

On release publication, `.github/workflows/npm-publish.yml:46-73` runs an inline Node script: prerelease → `next`; major ≥ registry `latest` major → `latest`; lower major → `latest-<major>`. It then runs `npm stage publish --tag "$NPM_DIST_TAG"` (`:75-78`).

## Why

Stated in the workflow comment (`.github/workflows/npm-publish.yml:37-45`): the release target branch "is just whatever the 'Target' dropdown held when the release was created and has been wrong in the past", and "publishing a maintenance line must never overwrite 'latest'". The comment also says no release-event data is used "so nothing untrusted reaches the script". So the reasons are correctness (avoid mis-tagging) and script-injection hygiene. The date of introduction was not traced (`decided` is only a year from the signals' latest history), and confidence is `high` because of the quoted comment, not because of git archaeology.

## Evidence

- [stated] `.github/workflows/npm-publish.yml:37-45`
- [code] `.github/workflows/npm-publish.yml:33-35` (`npm stage publish requires npm >= 11.15.0`), `:75-78`
- [absence] How `npm stage publish` authenticates and who promotes a staged package is not in the repo (Q-002).

## Consequences

- A maintenance release must have a lower major than npm `latest`, otherwise it takes `latest`.
- The `package.json` version must match SEMVER or the job throws.
- Releases need a network call to the npm registry at publish time.

## To confirm

Who promotes staged packages, and how does authentication work (Q-002)? Ask the author of `3ce6d0eb`.
