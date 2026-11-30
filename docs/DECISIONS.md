# Decisions

One entry per decision, so a choice is made once and recorded in one place. Supersede an entry with a new one; never edit history silently.

## D-001 Container registry stays Docker Hub — Status: superseded by D-002 (2026-11-30), recorded 2026-11-12
**Context:** The playbook defaults new projects to GHCR. msb-bot already pushes to Docker Hub from a hardened pipeline.
**Options:** A) migrate to GHCR, B) stay on Docker Hub.
**Decision:** B, stay on Docker Hub (`falkkuehnel/msb-bot`).
**Why:** cross-project decision D3 in `ai-development-skill`: no migration for existing projects; GHCR for new ones.
**Consequences:** CI needs `DOCKERHUB_USERNAME` / `DOCKERHUB_TOKEN` secrets.
**Revisit when:** Docker Hub pull limits or pricing hit the deployment, or D3 is superseded.

## D-002 Container registry moves to GHCR — Status: decided, recorded 2026-11-30
**Deciders:** Falk. **Supersedes:** D-001.
**Context:** The repo moved from a personal account to the `makerspacebonn` org, where the Docker Hub secrets do not exist, so the first push after the move could not publish an image. The bot is also meant to move to the Verein's own instance (BACKLOG #31), which should not depend on Falk's personal Docker Hub account.
**Options:** A) add Falk's Docker Hub secrets to the org repo, B) push to GHCR under the org.
**Decision:** B, `ghcr.io/makerspacebonn/msb-bot`, pushed with the workflow's `GITHUB_TOKEN` (`packages: write` on the image job only).
**Consequences:** no registry secrets to manage in CI. The server pulls from GHCR: it needs `docker login ghcr.io` with a token that has `read:packages`, unless the package is made public. This is a project exception to playbook D3 (no registry migration for existing projects).
**Revisit when:** the Verein's hosting needs a different registry.
