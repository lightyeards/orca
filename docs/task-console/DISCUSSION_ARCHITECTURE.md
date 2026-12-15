# Task Console: discussion and execution

## Workspaces

Open a task collection and switch between **Chat discussion** and **Task Console** in the same Orca window. Task Console owns dispatch, suggestion cards, plan confirmation, task tabs, Worktree isolation, dependencies, evidence, review, and merge. Its component stays mounted when hidden, so navigation does not cancel execution or stop plan scheduling. Discussion uses the collection's workspace identity and serves as a separate, reply-only chat. Merely asking a question never creates a task, task Worktree, or execution agent.

Create, rename, switch, and remove discussion topics. A topic has its own input draft, selected evidence and model. Selecting a model is local UI state and does not call the target. The UI can show the sessions in the same topic while each session owns its own provider context. Normal consecutive turns use exactly the same live native session. Changing the preset or model drops the active session binding, not its history. Switching back also defaults to a clean session. The resume picker is explicit and only resumes a proven live native session.

## Data and provider compatibility

The existing task-console workflow store has a new `discussion` kind, scoped by collection ID. It uses the existing SQLite optimistic revision (and fallback store); no table rewrite or destructive migration is necessary. Topic metadata, native session IDs, lightweight draft/attachment references, and preparation and send checkpoints are saved there. Native journals remain the source of truth for message history and delivery. Metadata validation refuses unknown schema versions or invalid/duplicate session identity, rather than replacing saved data. Files selected as text evidence are bounded and reviewed as draft material. Images are stored by Orca's existing task-console attachment handler; the discussion workflow stores their references, not duplicate base64.

A discussion-native session has a dedicated ID namespace. Session creation uses an existing Orca project workspace instead of creating a Worktree. Preset ID, Harness, selected or reported model, and configured provider route identify an execution choice; resolved provider routing is rechecked before creation and transmission. A missing provider-reported model is displayed as the preset/provider default, not an invented model identifier.

All discussion and preparation sessions use the existing host-enforced reply-only protection, not a system-prompt-only promise. This denies model tools in this surface. Read project data by explicitly attaching or referencing the selected material instead. Warm continuation can use the same live provider child. Ephemeral Codex, Claude, and tool-free ACP sessions do not promise cold provider-context recovery; each Harness may behave differently. The native host refuses to create a replacement child for an already-used discussion session. After child exit or an application restart, Orca restores the discussion data and journal but asks to start clean or use `@distill` if the native session cannot be safely continued. It never silently copies the transcript into a blank child.

The previous flagship topics are read from their original records and visible under **Previous flagship discussions**. No old data is rewritten, and historical transcripts remain independently readable. The original entry remains available as a compatibility fallback until Windows/Harness parity is verified. The new discussion workspace does not use the old fixed-eight-message replay.

## User-controlled handoff

- In a completed discussion response, use **Turn into task** to review and edit a draft. Nothing runs at transfer. The Task Console input keeps its prior draft, and task dispatch uses the usual explicit command and confirmation rules. A source topic/message ID is retained as provenance. Quoted model-generated commands do not run.
- From a task's details, use **Reference in discussion**, choose which material to keep, and choose an existing or new discussion. Nothing calls a model at transfer. Git references identify the scoped branch and commits, and expose selected repository-relative paths. Raw logs and patches are not included automatically; review and paste the specific excerpt if needed. Both brief model outputs and manually supplied excerpts are filtered for common credential patterns, but still review what you send.

These handoffs do not share underlying session IDs, input drafts, entire histories, or unrelated task records.

## Branching a discussion

Open the **…** menu on a finished message and choose **Branch into new chat**. Orca opens a new discussion with a text snapshot ending at that message. The source discussion, session, and unsent draft stay unchanged. Creating the branch does not call a model or create a Git branch or Worktree.

If you continue with the same model and provider, the first ordinary send includes text from the source model session up to your branch point. Other model sessions are shown for reference only. You can choose **Continue without copied context**, or switch models to keep the new send clean. To pass selected context to a different model, use `@distill` and confirm the result. Attachments are not copied or resent automatically. Oversize or unavailable source text produces an explicit message rather than a silently truncated branch.
