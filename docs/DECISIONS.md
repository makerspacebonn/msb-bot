# Decisions

One entry per decision, so a choice is made once and recorded in one place. Supersede an entry with a new one; never edit history silently.

## D-001 Container registry stays Docker Hub — Status: decided (playbook D3), recorded 2026-11-12
**Context:** The playbook defaults new projects to GHCR. msb-bot already pushes to Docker Hub from a hardened pipeline.
**Options:** A) migrate to GHCR, B) stay on Docker Hub.
**Decision:** B, stay on Docker Hub (`falkkuehnel/msb-bot`).
**Why:** cross-project decision D3 in `ai-development-skill`: no migration for existing projects; GHCR for new ones.
**Consequences:** CI needs `DOCKERHUB_USERNAME` / `DOCKERHUB_TOKEN` secrets.
**Revisit when:** Docker Hub pull limits or pricing hit the deployment, or D3 is superseded.
