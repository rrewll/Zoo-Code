# CLI v2 comparison with Cline and CLI v1

This document compares the command line and the interactive commands of the Cline CLI, CLI v1, and CLI v2. [cli-v2-plan.md](cli-v2-plan.md) is the specification of CLI v2.

## Sources

- Cline: `apps/cli/src` in `cline/cline`, commit `e75f316da78292d15add2865b89eec8503f24b55` (2026-12-11). The flags are in `commands/program.ts` and `main.ts`. The slash commands are in `tui/commands/slash-command-registry.ts`. The keys are in `tui/hooks/use-root-keyboard.ts`.
- CLI v2: the "Command line", "Interactive mode", and "Storage" sections of [cli-v2-plan.md](cli-v2-plan.md).
- CLI v1: `apps/cli/src/index.ts`, `apps/cli/src/lib/utils/commands.ts`, `apps/cli/src/ui/hooks/useGlobalInput.ts`, and `apps/cli/src/ui/components/autocomplete/triggers/`.

## Notes column

| Note              | Meaning                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------- |
| Same in all three | CLI v2 uses the same name as Cline and CLI v1.                                          |
| Like Cline        | CLI v2 uses the Cline name. CLI v1 does not have the function or uses a different name. |
| Like CLI v1       | CLI v2 uses the CLI v1 name. Cline does not have the function or uses a different name. |
| New in CLI v2     | Cline and CLI v1 do not have the function with this name.                               |
| Missing           | Cline has the function. CLI v2 does not.                                                |

A dash (—) means that the CLI does not have the function.

## Root command: prompt and run mode

| Command or flag           | Cline                                                  | CLI v1                                    | CLI v2                                    | Notes                                                               |
| ------------------------- | ------------------------------------------------------ | ----------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------- |
| Binary name               | `cline`                                                | `roo`                                     | `zoo`                                     | New in CLI v2. CLI v1 and CLI v2 can be installed at the same time. |
| Prompt argument           | `[prompt]`                                             | `[prompt]`                                | `[prompt]`                                | Same in all three                                                   |
| Prompt from a file        | — (pipe to stdin)                                      | `--prompt-file <path>`                    | `--prompt-file <path>`                    | Like CLI v1                                                         |
| Interactive TUI           | `-i, --tui`. Without a prompt, the TUI is the default. | Default                                   | Default                                   | Like CLI v1. CLI v2 has no flag. Without a TTY, it uses print mode. |
| Print one result and exit | A prompt without `--tui`                               | `-p, --print`                             | `-p, --print`                             | Like CLI v1. Cline uses `-p` for plan mode.                         |
| Output format             | `--json`                                               | `--output-format text\|json\|stream-json` | `--output-format text\|json\|stream-json` | Like CLI v1                                                         |
| NDJSON commands on stdin  | —                                                      | `--stdin-prompt-stream`                   | `--stdin-prompt-stream`                   | Like CLI v1                                                         |
| Exit only on a signal     | —                                                      | `--signal-only-exit`                      | `--signal-only-exit`                      | Like CLI v1                                                         |
| Exit on task completion   | Default for a prompt                                   | `--oneshot`                               | `--oneshot`                               | Like CLI v1. Cline has no flag.                                     |
| Exit on an API error      | —                                                      | `--exit-on-error`                         | `--exit-on-error`                         | Like CLI v1                                                         |
| ACP agent over stdio      | `--acp`                                                | —                                         | `--acp`                                   | Like Cline                                                          |
| Run in the background hub | `-z, --zen`                                            | —                                         | —                                         | Missing. The hub is a later phase.                                  |
| Timeout                   | `-t, --timeout <seconds>`                              | —                                         | —                                         | Missing                                                             |
| Kanban app                | `--kanban`, `kanban`                                   | —                                         | —                                         | Missing                                                             |

## Root command: session and workspace

| Command or flag             | Cline                | CLI v1                                  | CLI v2                                                   | Notes                                                                |
| --------------------------- | -------------------- | --------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------- |
| Resume a session by ID      | `--id <session-id>`  | `--session-id <session-id>`             | `--session-id <session-id>`                              | Like CLI v1                                                          |
| Resume the most recent task | —                    | `-c, --continue`                        | `-c, --continue`                                         | Like CLI v1. Cline uses `-c` for the working directory.              |
| Create a task with an ID    | —                    | `--create-with-session-id <session-id>` | `--create-with-session-id <session-id>`                  | Like CLI v1                                                          |
| Working directory           | `-c, --cwd <path>`   | `-w, --workspace <path>`                | `-w, --workspace <path>`                                 | Like CLI v1                                                          |
| Run in a git worktree       | `--worktree`         | —                                       | —                                                        | Missing                                                              |
| Data directory              | `--data-dir <path>`  | — (fixed `~/.roo` and `~/.vscode-mock`) | `--data-dir <path>` (default `~/.zoo`)                   | Like Cline                                                           |
| Configuration directory     | `--config <path>`    | —                                       | — (part of the data directory)                           | Missing                                                              |
| Temporary storage           | — (use `--data-dir`) | `--ephemeral`                           | — (`--ephemeral` is accepted and ignored with a warning) | Like Cline. CLI v2 keeps the flag so that CLI v1 command lines work. |
| Hooks directory             | `--hooks-dir <path>` | —                                       | —                                                        | Missing                                                              |

## Root command: agent

| Command or flag    | Cline                                                  | CLI v1                                          | CLI v2                                          | Notes                                                                                                                   |
| ------------------ | ------------------------------------------------------ | ----------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Provider           | `-P, --provider <id>` (default `cline`)                | `--provider <id>` (default `openrouter`)        | `--provider <id>` (default `openrouter`)        | Same in all three. Cline adds `-P`. The default is like CLI v1. CLI v1 accepts 5 providers. CLI v2 accepts all of them. |
| API key            | `-k, --key <key>`. Cline saves the key.                | `-k, --api-key <key>`                           | `-k, --api-key <key>`                           | Like CLI v1. CLI v2 does not save the key.                                                                              |
| Model              | `-m, --model <id>`                                     | `-m, --model <id>`                              | `-m, --model <id>`                              | Same in all three                                                                                                       |
| Provider profile   | —                                                      | —                                               | `--profile <name>`                              | New in CLI v2                                                                                                           |
| API base URL       | — (`auth -b, --baseurl`)                               | —                                               | `--base-url <url>`                              | New in CLI v2. Cline sets the base URL with `auth`.                                                                     |
| Reasoning effort   | `--thinking <level>`                                   | `-r, --reasoning-effort <effort>`               | `-r, --reasoning-effort <effort>`               | Like CLI v1                                                                                                             |
| Mode               | `-p, --plan`, `-a, --act` (hidden)                     | `--mode <slug>`                                 | `--mode <slug>`                                 | Like CLI v1. Cline has two fixed modes. Zoo Code has built-in and custom modes.                                         |
| Approval           | `-y, --yolo`, `--auto-approve <boolean>`. Default: on. | `-a, --require-approval`. Default: approve all. | `-a, --require-approval`. Default: approve all. | Like CLI v1. The Cline flags have the opposite meaning. The default is the same.                                        |
| Mistake limit      | `--retries <count>`                                    | `--consecutive-mistake-limit <limit>`           | `--consecutive-mistake-limit <limit>`           | Like CLI v1                                                                                                             |
| Context compaction | `--compaction <mode>`                                  | —                                               | —                                               | Missing                                                                                                                 |
| System prompt      | `-s, --system <prompt>`                                | —                                               | —                                               | Missing                                                                                                                 |
| Shell for commands | —                                                      | `--terminal-shell <path>`                       | `--terminal-shell <path>`                       | Like CLI v1                                                                                                             |

## Root command: other flags

| Command or flag  | Cline                      | CLI v1                   | CLI v2                               | Notes                                        |
| ---------------- | -------------------------- | ------------------------ | ------------------------------------ | -------------------------------------------- |
| Debug output     | `-v, --verbose`            | `-d, --debug`            | `-d, --debug`                        | Like CLI v1                                  |
| Extension bundle | —                          | `-e, --extension <path>` | `-e, --extension` (ignored)          | Like CLI v1. CLI v2 ignores the value.       |
| Version          | `-V, --version`, `version` | `-V, --version`          | `-V, --version`                      | Same in all three. Cline also has a command. |
| Help             | `-h, --help`               | `-h, --help`             | `-h, --help`                         | Same in all three                            |
| Update           | `update`, `--update`       | `upgrade`                | `upgrade` (installs in `~/.zoo/cli`) | Like CLI v1                                  |

## Commands

| Command                    | Cline                                    | CLI v1                       | CLI v2                       | Notes                                                               |
| -------------------------- | ---------------------------------------- | ---------------------------- | ---------------------------- | ------------------------------------------------------------------- |
| List slash commands        | —                                        | `list commands`              | `list commands`              | Like CLI v1                                                         |
| List modes                 | —                                        | `list modes`                 | `list modes`                 | Like CLI v1                                                         |
| List models                | `local` (Ollama and LM Studio only)      | `list models`                | `list models`                | Like CLI v1                                                         |
| List provider profiles     | —                                        | —                            | `list profiles`              | New in CLI v2                                                       |
| List sessions              | `history` (alias `h`)                    | `list sessions`              | `list sessions`              | Like CLI v1                                                         |
| Delete or update a session | `history delete`, `history update`       | —                            | `/history` in the TUI        | New in CLI v2. Cline has a command-line form.                       |
| Export a session to HTML   | `history export <sessionId>`             | —                            | —                            | Missing                                                             |
| Import history             | —                                        | —                            | `import history`             | New in CLI v2                                                       |
| Import settings            | —                                        | —                            | `import settings`            | New in CLI v2                                                       |
| Show the configuration     | `config`                                 | —                            | `/settings` in the TUI       | Like Cline `/settings` in the TUI. CLI v2 has no command-line form. |
| Provider authentication    | `auth [provider]` sets a key and a model | `auth status`, `auth logout` | `auth status`, `auth logout` | Like CLI v1. The Cline `auth` command has a different function.     |
| MCP servers                | `mcp install`, `mcp uninstall`           | —                            | —                            | Missing                                                             |
| Plugins and skills         | `plugin`, `skill`                        | —                            | —                            | Missing                                                             |
| Diagnostics                | `doctor`                                 | —                            | —                            | Missing                                                             |
| Hook payload               | `hook`                                   | —                            | —                            | Missing                                                             |
| Chat channels              | `connect [channel]`                      | —                            | —                            | Missing. A non-goal of CLI v2.                                      |
| Schedules                  | `schedule` (11 or more subcommands)      | —                            | —                            | Missing. A non-goal of CLI v2.                                      |
| Hub daemon and dashboard   | `hub`, `dashboard`                       | —                            | —                            | Missing. The hub is a later phase.                                  |

## Interactive mode: slash commands

| Function                   | Cline                          | CLI v1                       | CLI v2                         | Notes                                                                                                                                                                               |
| -------------------------- | ------------------------------ | ---------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start a new session        | `/clear`                       | `/new`                       | `/new` (alias `/clear`)        | Like CLI v1. The alias `/clear` is like Cline.                                                                                                                                      |
| Switch the model           | `/model`                       | —                            | `/model [id]`                  | Like Cline                                                                                                                                                                          |
| Switch the mode            | `Tab` (plan and act)           | `!` trigger                  | `/mode [slug]`                 | New in CLI v2. CLI v2 also keeps the CLI v1 `!` trigger.                                                                                                                            |
| Change the auto-approval   | `Shift+Tab`, `/settings`       | — (`-a` flag only)           | `/approval [all\|ask]`         | New in CLI v2                                                                                                                                                                       |
| Show the history           | `/history`                     | `#` trigger                  | `/history`                     | Like Cline. CLI v2 also keeps the CLI v1 `#` trigger.                                                                                                                               |
| Resume a session           | From `/history`                | `#` trigger                  | `/resume [id]`, `/history`     | Like Cline for `/history`. `/resume` is new in CLI v2.                                                                                                                              |
| Show and edit the settings | `/settings` (alias `/config`)  | —                            | `/settings` (alias `/config`)  | Like Cline                                                                                                                                                                          |
| Compact the context        | `/compact`                     | —                            | `/condense` (alias `/compact`) | New in CLI v2. The alias `/compact` is like Cline. Cline summarizes the full transcript and has `--compaction` strategies. Zoo Code summarizes the messages since the last summary. |
| Help                       | `/help`                        | `?` trigger                  | `/help`                        | Same in all three                                                                                                                                                                   |
| Exit                       | `/quit`                        | `Ctrl+C` two times           | `/exit` (alias `/quit`)        | New in CLI v2. The alias `/quit` is like Cline.                                                                                                                                     |
| Restore a checkpoint       | `/undo`                        | —                            | —                              | Missing                                                                                                                                                                             |
| Fork the session           | `/fork`                        | —                            | —                              | Missing                                                                                                                                                                             |
| MCP servers                | `/mcp`                         | —                            | —                              | Missing                                                                                                                                                                             |
| Skills                     | `/skills`                      | — (`/` lists skill commands) | — (`/` lists skill commands)   | Missing                                                                                                                                                                             |
| Plugins                    | `/plugins`                     | —                            | —                              | Missing                                                                                                                                                                             |
| Color theme                | `/theme`                       | —                            | —                              | Missing                                                                                                                                                                             |
| Account                    | `/account`                     | —                            | —                              | Missing                                                                                                                                                                             |
| Agent team                 | `/team <prompt>`               | —                            | —                              | Missing                                                                                                                                                                             |
| Custom slash commands      | Workflows, skills, and plugins | Custom and project commands  | Custom and project commands    | Like CLI v1                                                                                                                                                                         |

## Interactive mode: input triggers and keys

| Function                         | Cline                                                                                              | CLI v1             | CLI v2             | Notes                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------ | ------------------ | --------------------------------------------------- |
| Slash commands                   | `/`                                                                                                | `/`                | `/`                | Same in all three                                   |
| Mention a file                   | `@`                                                                                                | `@`                | `@`                | Same in all three                                   |
| Pick a mode                      | —                                                                                                  | `!`                | `!`                | Like CLI v1                                         |
| Pick a task from the history     | `Opt+H`                                                                                            | `#`                | `#`                | Like CLI v1                                         |
| Show the keys                    | `Opt+K`                                                                                            | `?`                | `?`                | Like CLI v1                                         |
| New line                         | `Shift+Enter`                                                                                      | `Shift+Enter`      | `Shift+Enter`      | Same in all three                                   |
| Next mode                        | `Tab` (plan and act)                                                                               | `Ctrl+M`           | `Ctrl+M`           | Like CLI v1                                         |
| Toggle the auto-approval         | `Shift+Tab`                                                                                        | —                  | `Shift+Tab`        | Like Cline                                          |
| Move the focus                   | —                                                                                                  | `Tab`              | `Tab`              | Like CLI v1. Cline uses `Tab` to switch the mode.   |
| Show the todo list               | —                                                                                                  | `Ctrl+T`           | `Ctrl+T`           | Like CLI v1                                         |
| Stop the agent                   | `Esc`                                                                                              | `Esc`              | `Esc`              | Same in all three                                   |
| Restore a checkpoint             | `Esc` two times                                                                                    | —                  | —                  | Missing                                             |
| Exit                             | `Ctrl+C` (empty input), `Ctrl+D`                                                                   | `Ctrl+C` two times | `Ctrl+C` two times | Like CLI v1                                         |
| Clear the conversation           | `Ctrl+L`                                                                                           | —                  | —                  | Missing                                             |
| Send input while the agent runs  | `Ctrl+S`                                                                                           | — (message queue)  | — (message queue)  | Like CLI v1                                         |
| Command palette                  | `Ctrl+P`                                                                                           | —                  | —                  | Missing                                             |
| Shortcut for each palette action | `Opt+<letter>`, for example `Opt+M` (model), `Opt+H` (history), `Opt+S` (settings), `Opt+Q` (quit) | —                  | —                  | Missing. The command palette shows these shortcuts. |
| Input history                    | `Up`, `Down`                                                                                       | `Up`, `Down`       | `Up`, `Down`       | Same in all three                                   |
