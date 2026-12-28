import type { HelpChapter } from './task-console-help-types'

export const HELP_CHAPTERS_EN: HelpChapter[] = [
  {
    id: 'getting-started',
    number: '01',
    group: 'Basics',
    kicker: 'Page 1 / 6 · Core Workflow',
    navTitle: 'Quick Start & Flow',
    title: 'Quick Start & Core Workflow',
    summary:
      'Task Console organizes multi-agent collaboration by Task Collection. Each code-editing subtask runs in an isolated Git worktree and merges cleanly back to your base branch.',
    keywords: ['start', 'collection', 'worktree', 'git', 'init', 'merge', 'workflow', 'tabs'],
    sections: [
      {
        kind: 'steps',
        title: '4 Steps from Idea to Merged Code',
        items: [
          {
            step: 'STEP 1',
            title: 'Create a Collection',
            description: 'Click + on the left sidebar to pick a project, master agent, and name.',
            tone: 'note'
          },
          {
            step: 'STEP 2',
            title: 'Prepare Git / Worktree',
            description:
              'For plain folders, run non-modal AI Git Init to generate .gitignore without locking the UI.',
            tone: 'default'
          },
          {
            step: 'STEP 3',
            title: 'Dispatch or @plan',
            description:
              'Send @ commands to spawn parallel subtasks or run @plan for a dependency-ordered DAG.',
            tone: 'default'
          },
          {
            step: 'STEP 4',
            title: 'Review & Merge',
            description:
              'Review captured choices in Confirmations, then merge all worktrees in one step.',
            tone: 'success'
          }
        ]
      },
      {
        kind: 'cards',
        title: 'Four Pinned Top Workspace Tabs',
        columns: 2,
        items: [
          {
            tag: 'Brainstorm',
            tagTone: 'default',
            title: 'Chat Discussion',
            description:
              'Lightweight discussion space with no worktree overhead; transfer finalized specs straight into Master Console.'
          },
          {
            tag: 'Command Center',
            tagTone: 'note',
            title: 'Master Console',
            description:
              'Manage subtasks, plans, shared contracts, and worktree merges on the left; converse and answer bottom dock cards on the right.'
          },
          {
            tag: 'Status View',
            tagTone: 'default',
            title: 'Overview',
            description:
              'Track progress across subtasks in the current collection and spot waiting or stalled work immediately.'
          },
          {
            tag: 'Decision Ledger',
            tagTone: 'success',
            title: 'Confirmations',
            description:
              'Per-collection ledger of business rules, UX choices, and API contracts with filters, chat jumps, and Markdown export.'
          }
        ]
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'Works Even Before Git Is Initialized',
        body: 'You can create a collection and run read-only analysis before Git exists. AI Git Init runs non-modally in the workspace and supports rolling back newly created .git and .gitignore files if cancelled.'
      }
    ]
  },
  {
    id: 'commands',
    number: '02',
    group: 'Basics',
    kicker: 'Page 2 / 6 · Command Cheatsheet',
    navTitle: 'Master @ Commands',
    title: 'Master Commands & @ Routing',
    summary:
      'Plain text messages talk directly to the master agent. Prefix with an @ command to spawn isolated worktree subtasks, follow up on existing tasks, or trigger @plan orchestration.',
    keywords: [
      '@plan',
      '@suggest',
      '@auto',
      'command',
      'routing',
      'read-only',
      'review',
      'followup'
    ],
    sections: [
      {
        kind: 'table',
        title: 'Common @ Commands',
        headers: ['Input Format', 'Action', 'When to Use'],
        rows: [
          {
            command: 'Plain text',
            commandTone: 'default',
            behavior: 'Master chat',
            detail:
              'Discuss requirements or architecture with the master model without creating a worktree.'
          },
          {
            command: '@profile task',
            commandTone: 'note',
            behavior: 'Spawn subtask',
            detail:
              'Creates an isolated Git worktree and task alias (e.g. @claudeds0001). Read-only check intents automatically skip worktree creation.'
          },
          {
            command: '@alias follow-up',
            commandTone: 'note',
            behavior: 'Continue task',
            detail:
              'Send extra instructions or images to an existing subtask; errored tasks resume in place with worktree progress preserved.'
          },
          {
            command: '@plan',
            commandTone: 'success',
            behavior: 'DAG orchestration',
            detail:
              'Breaks a goal into dependency-ordered subtasks with optional independent Verifier auto-acceptance.'
          },
          {
            command: '@suggest / @auto',
            commandTone: 'default',
            behavior: 'Smart routing',
            detail:
              '@suggest proposes a profile card for approval; @auto picks the best profile instantly using zero-token local rules.'
          }
        ]
      },
      {
        kind: 'examples',
        title: 'Try Ready-Made Prompts',
        items: [
          {
            title: 'Cross-Task Read-Only Code Review',
            prompt: '@codex review @dsh-oc-0001 changes for edge cases and path validation',
            description:
              'Mentioning an existing alias alongside review/check intent automatically attaches its Git diff snapshot in read-only mode.'
          },
          {
            title: 'Multi-Stage DAG Orchestration',
            prompt:
              '@plan split backend API contract, frontend integration, and unit tests with dependencies',
            description:
              'Opens the interactive plan editor so you can fine-tune agents, dependencies, and acceptance mode before dispatching.'
          }
        ]
      },
      {
        kind: 'callout',
        tone: 'success',
        title: 'Automatic Read-Only Detection',
        body: 'Prompts asking to inspect errors, audit code, or propose a plan before editing automatically skip worktree creation without requiring a manual mode toggle.'
      }
    ]
  },
  {
    id: 'plan-verifier',
    number: '03',
    group: 'Orchestration & Quota',
    kicker: 'Page 3 / 6 · DAG Orchestration',
    navTitle: '@plan & Verifier',
    title: '@plan Orchestration & Independent Verifier',
    summary:
      'Task Console includes a self-contained DAG scheduler that dispatches tasks by dependency order and can automatically verify and request fixes using an independent Verifier model.',
    keywords: ['plan', 'dag', 'dependency', 'verifier', 'acceptance', 'reject', '600s', 'timeout'],
    sections: [
      {
        kind: 'steps',
        title: 'Independent Verifier Loop',
        items: [
          {
            step: 'STEP 1',
            title: 'Draft DAG Plan',
            description: 'Generate dependency-linked steps with @plan and confirm owners.',
            tone: 'note'
          },
          {
            step: 'STEP 2',
            title: 'Dispatch Ready Nodes',
            description: 'Unblocked tasks run in parallel inside isolated worktrees.',
            tone: 'default'
          },
          {
            step: 'STEP 3',
            title: 'Independent Review',
            description: 'A separate Verifier profile checks diffs and test outcomes.',
            tone: 'default'
          },
          {
            step: 'STEP 4',
            title: 'Advance or Escalate',
            description:
              'Passes unlock downstream tasks automatically; failures loop back with fix notes or escalate to you.',
            tone: 'success'
          }
        ]
      },
      {
        kind: 'cards',
        title: 'Acceptance Modes',
        columns: 2,
        items: [
          {
            tag: 'Best with High-Quota Endpoints',
            tagTone: 'success',
            title: 'Independent Verifier Auto-Acceptance',
            description:
              'Ideal when backed by generous quota models (such as OpenCode Go). Automates multi-round verification and only interrupts you for business ambiguities or round limits.'
          },
          {
            tag: 'Manual Control',
            tagTone: 'default',
            title: 'Manual Step-by-Step Approval',
            description:
              'Pauses each completed node so you can inspect diffs and explicitly approve before downstream work starts.'
          }
        ]
      },
      {
        kind: 'callout',
        tone: 'note',
        title: '600s Helper Model Timeout',
        body: 'One-shot helper calls (plan drafting, independent Verifier checks, decision distillation, and overview summaries) default to a 600-second timeout so deep reasoning on large repos does not time out prematurely.'
      }
    ]
  },
  {
    id: 'cc-switch-quota',
    number: '04',
    group: 'Orchestration & Quota',
    kicker: 'Page 4 / 6 · Quota Strategy',
    navTitle: 'CC Switch Quota',
    title: 'CC Switch High-Quota Configuration',
    summary:
      'Group providers detected from CC Switch by endpoint in Settings so one toggle unlocks deeper automated collaboration rounds across all channels sharing a high-quota plan.',
    keywords: [
      'cc switch',
      'opencode',
      'deepseek',
      'muse',
      'quota',
      'rounds',
      'settings',
      'endpoint'
    ],
    sections: [
      {
        kind: 'steps',
        title: 'Configure High-Quota Collaboration in 3 Steps',
        items: [
          {
            step: 'STEP 1',
            title: 'Open Settings',
            description:
              'Click Open Settings on the left agent bar and scroll to Collaboration & Quota.',
            tone: 'note'
          },
          {
            step: 'STEP 2',
            title: 'Enable Endpoint Toggle',
            description:
              'Check a high-quota endpoint (e.g. opencode.ai) to cover every channel under it at once.',
            tone: 'success'
          },
          {
            step: 'STEP 3',
            title: 'Assign Helper Presets',
            description:
              'Choose dedicated Verifier and Decision Summarizer presets and tune max collaboration rounds.',
            tone: 'default'
          }
        ]
      },
      {
        kind: 'table',
        title: 'Key Collaboration Controls',
        headers: ['Setting', 'Scope', 'Recommended Use'],
        rows: [
          {
            command: 'High-quota endpoints',
            commandTone: 'success',
            behavior: 'Grouped by host',
            detail:
              'Enabling opencode.ai covers claude, dsh, and opencode profiles running models like deepseek-v4.1-flash and muse-ember-1.1.'
          },
          {
            command: 'Profile overrides',
            commandTone: 'default',
            behavior: 'Per-profile tuning',
            detail:
              'Keep Inherit Endpoint by default, or force specific custom agents to High or Standard.'
          },
          {
            command: 'Max round caps',
            commandTone: 'note',
            behavior: 'Loop safeguard',
            detail:
              'Grants higher Verifier and mailbox round budgets to high-quota endpoints while keeping standard plans lean.'
          },
          {
            command: 'Stall threshold',
            commandTone: 'warning',
            behavior: '60 – 1800 sec',
            detail: 'Default 180s silence alert; raise it when running long builds or test suites.'
          }
        ]
      },
      {
        kind: 'callout',
        tone: 'success',
        title: 'Strictly Read-Only & Zero Secrets',
        body: 'Task Console only reads provider names, app types, and endpoint hostnames from ~/.cc-switch/cc-switch.db. It never writes to the database and never reads or logs API keys or tokens.'
      }
    ]
  },
  {
    id: 'confirm-and-stall',
    number: '05',
    group: 'Confirmations & Safeguards',
    kicker: 'Page 5 / 6 · Human-in-the-Loop',
    navTitle: 'Dock, Ledger & Stalls',
    title: 'Bottom Confirmation Dock, Ledger & Stall Guard',
    summary:
      'Every business decision, permission prompt, task error, and silent stall surfaces cleanly above the Master Chat composer without blocking the rest of the workspace.',
    keywords: [
      'dock',
      'confirmation',
      'esc',
      'ledger',
      'export',
      'markdown',
      'stall',
      'stop',
      'watchdog'
    ],
    sections: [
      {
        kind: 'steps',
        title: 'End-to-End Decision Lifecycle',
        items: [
          {
            step: 'STEP 1',
            title: 'Dock Card Appears',
            description:
              'Questions, approvals, errors, and stalls dock directly above the composer.',
            tone: 'warning'
          },
          {
            step: 'STEP 2',
            title: 'Answer or Open Chat',
            description:
              'Pick a numbered option, type a reply, or jump straight to the subtask chat.',
            tone: 'default'
          },
          {
            step: 'STEP 3',
            title: 'Saved to Ledger',
            description: 'Decisions archive in Task Console SQLite without touching project Git.',
            tone: 'success'
          },
          {
            step: 'STEP 4',
            title: 'Reuse & Export',
            description:
              'New tasks inherit active decisions; export the full summary to Markdown anytime.',
            tone: 'note'
          }
        ]
      },
      {
        kind: 'cards',
        title: 'Three Common Interruptions Handled Gracefully',
        columns: 3,
        items: [
          {
            tag: 'Decisions & Approvals',
            tagTone: 'warning',
            title: 'Quick Options & Esc Collapse',
            description:
              'Press Esc to fold the dock into a single bar. Switching to Overview or a subtask tab keeps a compact reminder bar at the bottom.',
            shortcut: 'Esc'
          },
          {
            tag: 'Task Errors',
            tagTone: 'destructive',
            title: 'In-Place Worktree Resume',
            description:
              'Shows the failure summary and lets you resume immediately or send extra guidance without losing worktree changes.'
          },
          {
            tag: 'Silent Stall Watchdog',
            tagTone: 'note',
            title: '180s Silence Alert & Stop',
            description:
              'Interrupt, redirect with a new instruction, or snooze +5 min when a command hangs; running task cards also include a one-click Stop button.'
          }
        ]
      },
      {
        kind: 'callout',
        tone: 'warning',
        title: 'Exporting Your Decision Summary',
        body: 'Open the pinned Confirmations tab to filter by category (Business / UX / Contract / Architecture / Risk), jump back to the original chat, re-distill with AI, or export a clean .md specification.'
      }
    ]
  },
  {
    id: 'mailbox-and-faq',
    number: '06',
    group: 'Confirmations & Safeguards',
    kicker: 'Page 6 / 6 · Contracts & FAQ',
    navTitle: 'Contracts & FAQ',
    title: 'Async Mailbox, Shared Contracts & FAQ',
    summary:
      'Parallel subtasks can exchange interface contracts via the Shared Contracts drawer and structured mailbox messages without manual copy-paste.',
    keywords: ['mailbox', 'contracts', 'drawer', 'faq', 'troubleshoot', 'model', 'switch'],
    sections: [
      {
        kind: 'cards',
        title: 'Shared Contracts & Async Mailbox',
        columns: 2,
        items: [
          {
            tag: 'Slide-Over Overlay',
            tagTone: 'note',
            title: 'Shared Contracts Drawer',
            description:
              'Click Shared Contracts on the left task panel to inspect active API schemas and constraints in a non-crushing overlay drawer. Active contracts are injected into newly dispatched tasks.'
          },
          {
            tag: 'Structured Protocol',
            tagTone: 'success',
            title: 'Async Mailbox (ask / reply / escalate)',
            description:
              'Subtasks emit orca-mailbox blocks to align technical details asynchronously and escalate business-level questions directly to the bottom dock.'
          }
        ]
      },
      {
        kind: 'faq',
        title: 'Frequently Asked Questions',
        items: [
          {
            question: 'What should I do if a subtask stops producing output?',
            answer:
              'Once silence exceeds the configured threshold (default 180s), a Suspected Stall badge and bottom alert appear. You can also click Stop on the task card or Master thinking bar at any time.'
          },
          {
            question: 'Do Confirmations or Shared Contracts create files in my Git repo?',
            answer:
              'No. They are stored in Task Console SQLite so your project working tree stays clean unless you explicitly click Export .md.'
          },
          {
            question: 'How do I switch models mid-task?',
            answer:
              'Open that subtask tab from the top strip and pick another agent/model in the top model switcher bar; existing worktree edits stay intact.'
          },
          {
            question: 'Why has a downstream @plan task not started yet?',
            answer:
              'Open Plans on the left toolbar to check its upstream dependencies—it waits until upstream tasks finish and pass independent Verifier or manual acceptance.'
          }
        ]
      }
    ]
  }
]
