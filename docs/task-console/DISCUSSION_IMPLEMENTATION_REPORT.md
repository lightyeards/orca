# Discussion and Task Console implementation report

## Delivered

- Separate discussion and orchestration workspaces in one window. Current task and plan runners stay mounted when Chat discussion is shown.
- Persistent discussion topics, input drafts, evidence references, selected presets, and distinct native sessions. Existing presets and CC Switch remain the only credential sources.
- Clean model switches, an explicit resume option for a provably live session, and a native refusal when an already-used session would otherwise silently acquire an empty child.
- Manual `@distill` / `@提炼`, low-cost preparation by default, editable versioned confirmation, exact outgoing-text preview, question-only send, and journal-based no-replay protection.
- Editable, user-initiated handoff in both directions without automatic dispatch or model calls. Existing Task Console task commands, Worktree, approval, dependency, artifact and merge paths remain separate.
- Non-destructive access to legacy flagship history. The old entry remains available pending Windows and Harness parity; existing records are not rewritten.

## What automated checks exercise

- Original Task Console regression suite plus command parsing, source/excerpt limits and redaction, optional model opinions, and no automatic use of unrelated drafts or source IDs.
- Confirmation revision, budget, isolated model selection, and durable uncertain-send state. Legacy flagship and plan workflow revisions remain independent from discussion records after restarting the actual SQLite store.
- The native host, using a scripted provider and a persisted journal, refuses to dispatch the continuation to a blank provider after the original child is lost.

These are code-level tests, not calls to a Windows provider or a paid model. An estimate is not a provider token count. Very large or truncated histories produce an explicit warning or preparation failure rather than silently inventing context; paste the relevant original excerpt or use a smaller discussion. The app never falls back to full-history replay. Discussion is enforced reply-only, so files/data must be explicitly selected and attached/referenced. For task output, logs and patches are represented by scoped metadata and user-supplied excerpts rather than an automatic full export.

## Local acceptance

- [Architecture and provider behavior](DISCUSSION_ARCHITECTURE.md)
- [Preparation and send semantics](DISTILL_CONTEXT_DESIGN.md)
- [Windows and real Harness acceptance checklist](WINDOWS_DISCUSSION_ACCEPTANCE.md)

The Windows-specific renderer, real clipboard/image behavior, provider response and accounting, and real CC Switch Desktop data remain for local testing. Use the [feature branch](https://github.com/lightyeards/orca/tree/feat/task-console); do not merge to main for acceptance.
