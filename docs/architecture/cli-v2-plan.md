# CLI v2 plan

## Status

- Status: Draft (proposed).
- Authors: @rrewll.
- Reviewers: unassigned. Fill before circulating.
- Last updated: 2026-12-12.
- Code references: counts and line numbers are at commit `9f8e48366` (`main`). Symbol names stay valid after later edits. Line numbers and counts can drift.
- Summary: Build a new CLI that does not load the VS Code extension bundle. Move the agent out of the extension into shared packages behind host interfaces. The VS Code extension and CLI v2 both use these packages. Add an Agent Client Protocol (ACP) mode. Keep CLI v1 and the extension behavior unchanged during the migration.

## Context

### CLI v1

CLI v1 is in `apps/cli` (package `@roo-code/cli`, binary `roo`). Roo Code added it after Roo Code forked from Cline. Zoo Code inherited it.

CLI v1 does not contain an agent. It loads the built extension bundle (`src/dist/extension.js`) in Node:

1. `@roo-code/vscode-shim` creates a mock of the `vscode` API.
2. `ExtensionHost` patches `Module._resolveFilename` so that `require("vscode")` returns the mock.
3. The shim forwards webview `postMessage` calls to the CLI.
4. The CLI finds the agent state from the `ask` and `say` messages in the `ClineMessage` stream.

This design has these problems:

- The shim must implement each `vscode` API that the extension uses. A missing API fails only at run time.
- The agent state comes from message inference, not from an event contract.
- The extension has CLI-specific branches (`ROO_CLI_RUNTIME` in `ExecuteCommandTool.ts` and `ClineProvider.ts`).
- Only 5 providers read an API key from an environment variable.
- A session ends when the process ends.

### Cline reference design

Cline replaced the same kind of design with an SDK. The SDK has four layers: `@cline/shared`, `@cline/llms`, `@cline/agents`, and `@cline/core`. The CLI, the VS Code extension, and a desktop app are hosts of `@cline/core`. A `RuntimeHost` runs the agent in process, in a hub daemon, or in a cloud sandbox. Cline still keeps an older standalone host path for JetBrains.

Zoo Code does not merge code from Cline. The two code bases split before the Cline SDK existed. This plan uses the Cline layering as a reference only.

### Measured coupling

The numbers below come from a static analysis of the import closure of `packages/agent/core/task/Task.ts`. The analysis counts the files that import `vscode`. The runtime closure comes from an esbuild bundle. A bundle drops type-only imports. The full closure comes from `pnpm vscode-closure:check`. It follows type-only imports and workspace packages. A type-only `vscode` import also blocks a move into a package without VS Code.

| Scope                                   | Files | Files that import `vscode` |
| --------------------------------------- | ----- | -------------------------- |
| `src/core`, without tests               | 162   | 29                         |
| `Task.ts` runtime closure (esbuild)     | 421   | 60                         |
| `Task.ts` full closure (TypeScript API) | 633   | 101                        |

The full closure includes `ClineProvider` and `src/activate`, because `Task.ts` imports the `ClineProvider` type. It also includes `packages/cloud` and `packages/telemetry`, which import `vscode`. Phase 2 removes the `ClineProvider` edge.

The `vscode` uses in the closure fall into eight groups:

| Group                     | Main APIs                                                                                           | Main files                                                                                                                    | Effort                                  |
| ------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Configuration             | `workspace.getConfiguration`, `onDidChangeConfiguration`                                            | `ExecuteCommandTool.ts`, `NewTaskTool.ts`, `AttemptCompletionTool.ts`, `Task.ts`, `timeout-config.ts`, `networkProxy.ts`      | Low                                     |
| Workspace and file system | `workspaceFolders`, `workspace.fs`, `createFileSystemWatcher`, `RelativePattern`                    | `FileContextTracker.ts`, `RooIgnoreController.ts`, `CustomModesManager.ts`, `utils/path.ts`, `McpHub.ts`, code index          | Low to medium                           |
| Environment               | `env.appRoot` (ripgrep path), `env.language`, `clipboard`, `openExternal`, `uriScheme`, `machineId` | `services/ripgrep`, `glob/list-files.ts`, `search/file-search.ts`, `prompts/system.ts`                                        | Low                                     |
| Notifications and dialogs | `showErrorMessage` and related, `showInputBox`, `withProgress`, file dialogs                        | `McpHub.ts`, `ShadowCheckpointService.ts`, `utils/storage.ts`, webview handlers                                               | Low                                     |
| Editor                    | diff view, `TextEditor`, `WorkspaceEdit`, `tabGroups`, `languages.getDiagnostics`                   | `DiffViewProvider.ts`, `DecorationController.ts`, `integrations/diagnostics`, `mentions/index.ts`, `getEnvironmentDetails.ts` | High                                    |
| Terminal                  | `createTerminal`, shell integration events                                                          | `Terminal.ts`, `TerminalProcess.ts`, `TerminalRegistry.ts`                                                                    | Medium. `ExecaTerminal` already exists. |
| VS Code providers         | `vscode.lm`, `authentication.getSession`, `extensions.getExtension`                                 | `vscode-lm.ts`, `github-copilot.ts`                                                                                           | These stay in the extension.            |
| Extension storage         | `ExtensionContext`, `SecretStorage`                                                                 | `ContextProxy.ts`, `SecretStorageService.ts`, `zoo-code-auth.ts`, code index                                                  | Medium                                  |

The largest seam is not a `vscode` import. `Task.ts` calls its provider 37 times. The provider is `ClineProvider`, the webview view provider. The calls are:

| Call                                                                                                                                                                                             | Count       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| `getState()`                                                                                                                                                                                     | 16          |
| `context`                                                                                                                                                                                        | 5           |
| `taskHistoryStore`                                                                                                                                                                               | 5           |
| `postMessageToWebview`, `postStateToWebview*`, `flushPostStateToWebviewThrottled`                                                                                                                | 9           |
| `getSkillsManager`, `log`, `setMode`, `setProviderProfile`, `handleModeSwitch`, `updateTaskHistory`, `delegateParentAndOpenChild`, `reopenParentFromDelegation`, `clearPendingTaskAction`, `cwd` | 1 or 2 each |

## Goals

1. Run the Zoo Code agent from a terminal without the extension bundle and without `@roo-code/vscode-shim`.
2. Give CLI v2 the features of the VS Code extension that do not need an editor UI. The feature scope section lists them.
3. Add an ACP mode, so that ACP clients (for example, Zed) can use Zoo Code as an agent.
4. Move the shared agent code into packages that the extension and CLI v2 both use.
5. Keep the behavior of the VS Code extension the same at each step.
6. Keep CLI v1 working until maintainers decide to remove it.

## Non-goals

- A hub daemon, background sessions, or multi-client sessions. A later phase can add them. The design in this plan keeps that option open.
- Schedules, chat connectors, `doctor`, and an MCP install wizard.
- OpenTUI in the first CLI v2 release. See "TUI alternatives".
- A change to the webview message protocol.
- A change to the persisted task history format.
- A rename of the `@roo-code/` package scope.

## Decisions

| Decision             | Choice                       | Reason                                                                                                                                                                        |
| -------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime and TUI      | Node and Ink                 | Same toolchain as the monorepo. CLI v2 can reuse Ink components and test patterns from CLI v1. OpenTUI needs `bun:ffi`. The Node FFI is experimental. See "TUI alternatives". |
| Hub daemon           | Later phase                  | Large scope and a new security surface. A `RuntimeHost` interface keeps the option open.                                                                                      |
| Extra Cline features | None in v2                   | Focus on parity with the extension and on ACP.                                                                                                                                |
| CLI v1               | Keep as is                   | CLI v2 is in progress. Users and harnesses use CLI v1 now.                                                                                                                    |
| Migration style      | Step by step, in place first | Each step keeps the extension working. A big-bang rewrite is not safe for a 6,659-line `Task.ts`.                                                                             |

## Target architecture

```
@roo-code/types        schemas, settings, message types, agent event types
       ^
@roo-code/core         existing utilities: message-utils, task-history, worktree, custom-tools, debug-log
       ^
@roo-code/host         host interfaces only (no implementations, no vscode)
       ^
@roo-code/providers    API providers from src/api, without vscode-lm and github-copilot
       ^
@roo-code/agent        Task, tools, prompts, modes, rules, skills, MCP, checkpoints,
       ^               condense, context management, mentions, code index, persistence
       |
  +----+----------------------+-----------------------------+
  |                           |                             |
src (VS Code extension)    apps/cli-v2                   apps/cli (v1, unchanged)
  VS Code host impls         Node host impls               vscode-shim + extension bundle
  ClineProvider, webview     (@roo-code/host-node)
  DiffViewProvider           Ink TUI, print, stdin stream
  vscode-lm, github-copilot  ACP server
  code and terminal actions
```

Rules:

1. A package can import only from packages below it.
2. No file in `packages/*` imports `vscode`. The only exception is `packages/vscode-shim`.
3. `@roo-code/agent` gets all host capabilities through `@roo-code/host` interfaces.
4. Each host gives its own implementations when it creates the agent.

### New packages

| Package                                      | Contents                                           | Source                                                                                                                              |
| -------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `packages/host` (`@roo-code/host`)           | Host interfaces and the agent event types          | New                                                                                                                                 |
| `packages/host-node` (`@roo-code/host-node`) | Node implementations of the host interfaces        | New. Some parts come from `ExecaTerminal` and the v1 storage code.                                                                  |
| `packages/providers` (`@roo-code/providers`) | API handlers, transforms, and the provider factory | `src/api`                                                                                                                           |
| `packages/agent` (`@roo-code/agent`)         | The agent runtime                                  | `src/core` (without `webview`), and the `src/services`, `src/integrations`, `src/utils`, and `src/shared` files that the agent uses |
| `apps/cli-v2` (`@roo-code/cli-v2`)           | The new CLI                                        | New                                                                                                                                 |

`src/core/webview` stays in the extension. `ClineProvider` becomes the VS Code host of `@roo-code/agent`.

### Host interfaces

| Interface                      | Replaces                                                      | VS Code implementation                  | Node implementation                                            | ACP implementation                                                                                |
| ------------------------------ | ------------------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `ConfigReader`                 | `workspace.getConfiguration` reads in the agent               | VS Code settings                        | Settings file, environment variables, and flags                | Same as Node                                                                                      |
| `HostEnvironment`              | `env.appRoot`, `env.language`, `machineId`, `appName`         | `vscode.env`                            | Process values. The ripgrep path comes from `@vscode/ripgrep`. | Same as Node                                                                                      |
| `Notifier`                     | `show*Message`, `showInputBox`, `withProgress`                | VS Code notifications                   | Agent events that the TUI or the printer shows                 | Agent events                                                                                      |
| `WorkspaceAccess`              | `workspaceFolders`, `asRelativePath`, `workspace.fs`          | VS Code workspace                       | `cwd` and Node `fs`                                            | Client `fs/read_text_file` and `fs/write_text_file` when the client supports them, else Node `fs` |
| `FileWatcherFactory`           | `createFileSystemWatcher`                                     | VS Code watchers                        | A Node file watcher                                            | Same as Node                                                                                      |
| `StateStore` and `SecretStore` | `ExtensionContext.globalState`, `secrets`, `globalStorageUri` | `ExtensionContext`                      | Files in the CLI data directory                                | Same as Node                                                                                      |
| `EditorBridge`                 | `DiffViewProvider`, `open-file.ts`, decorations               | The current diff view                   | Direct save (the `saveDirectly` path)                          | Client file writes                                                                                |
| `DiagnosticsProvider`          | `languages.getDiagnostics`                                    | VS Code diagnostics                     | None. It returns no diagnostics.                               | None                                                                                              |
| `TerminalFactory`              | `TerminalRegistry`, `Terminal`                                | VS Code terminal with shell integration | `ExecaTerminal`                                                | Client `terminal/*` when the client supports it, else `ExecaTerminal`                             |
| `UrlOpener`                    | `env.openExternal`, OAuth callbacks through `uriScheme`       | VS Code URI handler                     | System browser and a loopback HTTP callback                    | Same as Node                                                                                      |
| `ProviderRegistry` hook        | Direct imports of `vscode-lm` and `github-copilot`            | Registers the two VS Code providers     | Registers nothing extra                                        | Same as Node                                                                                      |

### `TaskHost` and agent events

`TaskHost` replaces the 37 provider calls in `Task.ts`. It has these parts:

1. Settings access. This replaces `getState()`.
2. Task history access. This replaces `taskHistoryStore` and `updateTaskHistory`.
3. Mode and profile changes. This replaces `setMode`, `setProviderProfile`, and `handleModeSwitch`.
4. Delegation. This replaces `delegateParentAndOpenChild`, `reopenParentFromDelegation`, and `clearPendingTaskAction`.
5. An event sink. This replaces `postMessageToWebview` and the `postStateToWebview*` calls.

The agent emits typed events to the event sink. Examples: `task.started`, `message.added`, `message.updated`, `ask.pending`, `ask.resolved`, `tool.started`, `tool.finished`, `usage.updated`, `task.completed`, `task.aborted`, and `error`. `message.added` and `message.updated` carry the existing `ClineMessage`, so the persisted history format does not change.

In the extension, an adapter in `ClineProvider` changes these events into the current webview messages. The webview protocol does not change.

`TaskHost` must agree with the run-state target design in [task-lifecycle-target-architecture.md](./task-lifecycle-target-architecture.md). The persisted lifecycle reducers in `packages/agent/core/task-persistence/taskLifecycle.ts` do not change in this work.

## Feature scope

### Included in CLI v2

| Area         | Features                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tools        | `read_file`, `write_to_file`, `apply_diff`, `apply_patch`, `edit`, `edit_file`, `search_replace`, `list_files`, `search_files`, `codebase_search`, `execute_command`, `read_command_output`, `ask_followup_question`, `attempt_completion`, `new_task`, `switch_mode`, `update_todo_list`, `skill`, `run_slash_command`, `use_mcp_tool`, `access_mcp_resource`, MCP load, `generate_image` |
| Modes        | Built-in modes, custom modes (global and project), mode switch                                                                                                                                                                                                                                                                                                                             |
| Instructions | Rules directories, `AGENTS.md`, custom instructions, skills, slash commands                                                                                                                                                                                                                                                                                                                |
| MCP          | Global and project servers, stdio and remote transports, OAuth                                                                                                                                                                                                                                                                                                                             |
| Task control | Subtasks and delegation, message queue, todo list, checkpoints and restore, context condense, consecutive mistake limit, task history and resume                                                                                                                                                                                                                                           |
| Safety       | Auto-approval settings, `.rooignore`, protected files, destructive command guard                                                                                                                                                                                                                                                                                                           |
| Mentions     | File, folder, URL, git changes, git commit, command                                                                                                                                                                                                                                                                                                                                        |
| Providers    | All providers in `@roo-code/providers`, provider profiles, OAuth providers through `UrlOpener`                                                                                                                                                                                                                                                                                             |
| Other        | Codebase index, worktrees, image input, organization policy (MDM)                                                                                                                                                                                                                                                                                                                          |

### Excluded, because they need the VS Code editor UI

| Feature                                                                 | Reason                                                                                       |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Explain code, fix code, improve code, add to context (code actions)     | Need an editor selection                                                                     |
| Terminal add to context, terminal fix command, terminal explain command | Need the VS Code terminal panel                                                              |
| Diff view editor                                                        | CLI v2 shows a text diff and saves directly                                                  |
| Open tabs and visible editors in the environment details                | No editor                                                                                    |
| `@problems` and `@terminal` mentions                                    | No diagnostics source and no shared terminal. A later phase can add them through LSP or ACP. |
| VS Code Language Model and GitHub Copilot providers                     | Need the `vscode.lm` and `vscode.authentication` APIs                                        |
| Pop out, open in new tab, focus input, webview recovery                 | Webview features                                                                             |

### Deferred

- Marketplace install of modes and MCP servers.
- A hub daemon and background runs.

## CLI v2 design

### Shape

- Package `@roo-code/cli-v2` in `apps/cli-v2`. The binary name is `zoo`.
- `commander` for arguments, Ink for the TUI.
- A `RuntimeHost` interface with one implementation, `LocalRuntimeHost`. It creates the agent in process. A hub implementation can come later without a change to the CLI commands.

### Run modes

| Mode                    | Behavior                                                                                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| TUI (default)           | Interactive session. The UI renders agent events.                                                                                                    |
| `--print`               | One run. `--output-format text`, `json`, or `stream-json`.                                                                                           |
| `--stdin-prompt-stream` | The same NDJSON protocol as CLI v1 (`start`, `message`, `cancel`, `ping`, `shutdown`). Harnesses can change from v1 to v2 without a protocol change. |
| `--acp`                 | ACP agent over stdio.                                                                                                                                |

The "Command line" section gives the flags and commands for each mode.

### Command line

#### Compatibility rule

CLI v2 accepts each CLI v1 command, argument, flag, and short alias. Each one has the same name, value format, default, validation, and exit code as in CLI v1. A CLI v1 command line gives the same result when you replace `roo` with `zoo`. "Changes from CLI v1" lists the exceptions.

New flags and commands must not use a CLI v1 name or short alias. They must not change the meaning of a CLI v1 command line.

The CLI v2 binary is `zoo`. CLI v1 keeps its binary name, so the two CLIs can be installed at the same time.

Values come from these sources, in this order. This is the same order as in CLI v1.

1. The command line flag.
2. The environment variable. This applies to API keys only.
3. The saved settings in the data directory.
4. The default.

#### Root command

`zoo [options] [prompt]`

| Argument   | Description                                                                           |
| ---------- | ------------------------------------------------------------------------------------- |
| `[prompt]` | The task prompt. Quote a prompt that has spaces. `--prompt-file` replaces this value. |

Prompt and session flags:

| Flag                                    | Default | Description                                                                                                                                              |
| --------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--prompt-file <path>`                  | none    | Reads the prompt from a file. The file must exist.                                                                                                       |
| `--create-with-session-id <session-id>` | none    | Creates a new task with this ID. The ID must be a UUID. Not with `--session-id`, `--continue`, or `--stdin-prompt-stream`.                               |
| `--session-id <session-id>`             | none    | Resumes the task with this ID. The ID must be a UUID and the task must be in the workspace history. Not with `--continue`, a prompt, or `--prompt-file`. |
| `-c, --continue`                        | `false` | Resumes the most recent task in the workspace. Not with a prompt or `--prompt-file`.                                                                     |
| `-w, --workspace <path>`                | cwd     | Sets the workspace directory. The directory must exist.                                                                                                  |

Run mode and output flags:

| Flag                       | Default | Description                                                                                                                                                                                                  |
| -------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `-p, --print`              | `false` | Runs one task without the TUI, prints the result, and exits. Without a TTY, CLI v2 uses this mode and writes a warning, as CLI v1 does.                                                                      |
| `--output-format <format>` | `text`  | `text`, `json` (one result), or `stream-json` (one event on each line). Needs `--print`.                                                                                                                     |
| `--stdin-prompt-stream`    | `false` | Reads NDJSON commands (`start`, `message`, `cancel`, `ping`, `shutdown`) from stdin. Needs `--print`, `--output-format stream-json`, and piped stdin. Not with a prompt or `--prompt-file`.                  |
| `--signal-only-exit`       | `false` | Does not exit when a task completes or fails. Exits only on `SIGINT` or `SIGTERM`. Needs `--stdin-prompt-stream`.                                                                                            |
| `--oneshot`                | `false` | Exits when the task completes. `--print` sets this behavior too.                                                                                                                                             |
| `--exit-on-error`          | `false` | Exits on an API request error. Without this flag, the agent retries.                                                                                                                                         |
| `--acp`                    | `false` | New in CLI v2. Runs as an ACP agent over stdio. Not with a prompt, `--prompt-file`, `--print`, `--stdin-prompt-stream`, or a session flag. The ACP client sends the workspace, the session, and the prompts. |

Agent flags:

| Flag                                  | Default                     | Description                                                                                                                                    |
| ------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `--provider <provider>`               | `openrouter`                | Sets the API provider. CLI v2 accepts each provider ID in `@roo-code/types`. CLI v1 accepts 5 of them.                                         |
| `-k, --api-key <key>`                 | from the environment        | Sets the API key for the provider. CLI v2 does not save this key.                                                                              |
| `-m, --model <model>`                 | `anthropic/claude-opus-4.6` | Sets the model ID. CLI v1 and CLI v2 read this default from one shared constant.                                                               |
| `--mode <mode>`                       | `code`                      | Sets the start mode. The value is a built-in or custom mode slug.                                                                              |
| `-r, --reasoning-effort <effort>`     | `medium`                    | `unspecified`, `disabled`, `none`, `minimal`, `low`, `medium`, `high`, or `xhigh`. `unspecified` uses the model default.                       |
| `--consecutive-mistake-limit <limit>` | `10`                        | Sets the number of errors or repetitions before the agent asks for guidance. `0` disables the limit. The value must be a non-negative integer. |
| `-a, --require-approval`              | `false`                     | Asks the user to approve each action. Without this flag, CLI v2 approves all actions, as CLI v1 does.                                          |
| `--terminal-shell <path>`             | system shell                | Sets the absolute path to the shell for commands. CLI v2 ignores a path that is not valid and writes a warning.                                |
| `--profile <name>`                    | none                        | New in CLI v2. Uses a saved provider profile. `--provider`, `--model`, and `--api-key` override the values of the profile.                     |
| `--base-url <url>`                    | provider default            | New in CLI v2. Sets the API base URL for providers that use one, for example `openai`, `ollama`, and `lmstudio`.                               |

Other flags:

| Flag                     | Default        | Description                                                                                                                           |
| ------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `--ephemeral`            | `false`        | Kept so that CLI v1 command lines work. CLI v2 ignores it, writes a warning to stderr, and saves the task. See "Changes from CLI v1". |
| `--data-dir <path>`      | `~/.zoo`       | New in CLI v2. Sets the data directory. See "Storage".                                                                                |
| `-e, --extension <path>` | none           | Kept so that CLI v1 command lines work. CLI v2 ignores it. See "Changes from CLI v1".                                                 |
| `-d, --debug`            | `false`        | Writes debug output.                                                                                                                  |
| `-V, --version`          | not applicable | Writes the version.                                                                                                                   |
| `-h, --help`             | not applicable | Writes the help text.                                                                                                                 |

#### Commands

| Command           | Options                                                                                     | Description                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `list commands`   | `-w, --workspace`, `-k, --api-key`, `--format json\|text`, `-d, --debug`, `-e, --extension` | Lists the slash commands.                                                                         |
| `list modes`      | same as `list commands`                                                                     | Lists the modes.                                                                                  |
| `list models`     | same as `list commands`                                                                     | Lists the models of the provider.                                                                 |
| `list sessions`   | same as `list commands`                                                                     | Lists the tasks of the workspace. The text format is `<id>\t<started at>\t<title>`, as in CLI v1. |
| `list profiles`   | same as `list commands`                                                                     | New in CLI v2. Lists the saved provider profiles.                                                 |
| `upgrade`         | none                                                                                        | Installs the latest CLI v2 release in `~/.zoo/cli`.                                               |
| `auth status`     | `-v, --verbose`                                                                             | Shows if a legacy Roo auth token is still stored.                                                 |
| `auth logout`     | `-v, --verbose`                                                                             | Removes a stored legacy Roo auth token.                                                           |
| `import history`  | `--from <source>`, `--dry-run`, `--overwrite`, `--format json\|text`, `--data-dir`          | New in CLI v2. Copies task history into the data directory. See "Import".                         |
| `import settings` | `--from <source>`, `--dry-run`, `--overwrite`, `--format json\|text`, `--data-dir`          | New in CLI v2. Copies provider profiles and settings into the data directory. See "Import".       |

The `--format` default is `json` for all `list` commands and `text` for the `import` commands. The `list` commands also accept `--data-dir`.

#### Environment variables

| Variable                    | Use                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`         | API key for `anthropic`. Same as CLI v1.                                                |
| `OPENAI_API_KEY`            | API key for `openai-native`. Same as CLI v1.                                            |
| `GOOGLE_API_KEY`            | API key for `gemini`. Same as CLI v1.                                                   |
| `OPENROUTER_API_KEY`        | API key for `openrouter`. Same as CLI v1.                                               |
| `VERCEL_AI_GATEWAY_API_KEY` | API key for `vercel-ai-gateway`. Same as CLI v1.                                        |
| Other `<PROVIDER>_API_KEY`  | New in CLI v2. One name for each other provider. The provider definition sets the name. |
| `ROO_EXTENSION_PATH`        | CLI v2 ignores it, as it ignores `--extension`.                                         |

#### Output and exit codes

- `--output-format json` and `stream-json` write the same event schema as CLI v1. Move the schema types from `apps/cli/src/types/json-events.ts` to `@roo-code/types`, so that both CLIs use one definition.
- The `--stdin-prompt-stream` commands use the `RooCliInputCommand` types in `@roo-code/types`, as in CLI v1.
- The `list --format json` output has the same shape as in CLI v1.
- The exit code is `0` on success and `1` on an error, as in CLI v1. Error text goes to stderr with the `[CLI]` prefix.

#### Changes from CLI v1

| Item                                    | CLI v1                                                                                        | CLI v2                                                                                                                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-e, --extension`, `ROO_EXTENSION_PATH` | Loads the extension bundle from this path.                                                    | No extension bundle. CLI v2 accepts the value, ignores it, and writes a deprecation warning to stderr. It does not exit with an error.                                           |
| `--provider`                            | 5 providers.                                                                                  | All providers. A value that CLI v1 accepts has the same meaning.                                                                                                                 |
| `--ephemeral`                           | Uses temporary storage. Writes no task history or settings.                                   | CLI v2 accepts the flag, ignores it, and writes a warning to stderr. It saves the task as usual.                                                                                 |
| `upgrade`                               | Installs the latest CLI v1 release.                                                           | Installs the latest CLI v2 release in `~/.zoo/cli`.                                                                                                                              |
| Task history and settings               | In `~/.roo/cli-settings.json` and `~/.vscode-mock/global-storage`, the `vscode-shim` default. | In `~/.zoo/storage`, in the format of the extension global storage and global state. `list sessions`, `--session-id`, and `--continue` find CLI v1 tasks after `import history`. |
| API keys and provider profiles          | In `~/.vscode-mock/global-storage/secrets.json`, a plain JSON file.                           | In the OS secret store. If no OS secret store is available, in `~/.zoo/secrets.json` with `0600` permissions.                                                                    |

CLI v2 does not read `cli-settings.json`. It keeps its settings as extension settings. `import settings --from cli-v1` changes the CLI v1 keys into extension settings:

| CLI v1 key                                      | CLI v2 setting                                                |
| ----------------------------------------------- | ------------------------------------------------------------- |
| `mode`                                          | `mode`                                                        |
| `provider`, `model`                             | `apiProvider` and the model ID of the active provider profile |
| `reasoningEffort`, `consecutiveMistakeLimit`    | The fields with the same names in the active provider profile |
| `requireApproval`, `dangerouslySkipPermissions` | `autoApprovalEnabled` and the `alwaysAllow*` keys             |
| `oneshot`                                       | A CLI v2 setting with the same name                           |
| `onboardingProviderChoice`                      | Not used. CLI v2 does not import it.                          |

CLI v2 does not add Cline flags that conflict with CLI v1 short aliases. For example, Cline uses `-p` for plan mode, `-c` for the working directory, and `-a` for act mode.

[cli-v2-comparison.md](cli-v2-comparison.md) compares the flags, commands, slash commands, and keys of Cline, OpenCode, CLI v1, and CLI v2.

### Interactive mode

The TUI keeps each CLI v1 slash command, input trigger, and key. The new commands use names that CLI v1 does not use.

#### Slash commands

| Command                | Alias      | Description                                                                                                                                                                                                                                                                       |
| ---------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/new`                 | `/clear`   | Starts a new task. Same as CLI v1.                                                                                                                                                                                                                                                |
| `/model [id]`          | none       | Without an argument, opens a picker for the provider profile and the model. With an argument, sets the model.                                                                                                                                                                     |
| `/mode [slug]`         | none       | Without an argument, opens the mode picker. With an argument, switches to the mode. The `!` trigger and `Ctrl+M` do the same as in CLI v1.                                                                                                                                        |
| `/approval [all\|ask]` | none       | `all` approves all actions, as CLI v2 does without `-a`. `ask` asks for each action, as `-a` does. Without an argument, opens an editor for the auto-approval settings of the extension: `autoApprovalEnabled`, the `alwaysAllow*` keys, `allowedCommands`, and `deniedCommands`. |
| `/history`             | none       | Shows the tasks of the workspace, the same list as `list sessions`. The user can resume or delete a task. A filter shows the tasks of all workspaces. The `#` trigger does the same as in CLI v1.                                                                                 |
| `/resume [id]`         | none       | Resumes the task with this ID. Without an argument, resumes the most recent task of the workspace, as `--continue` does.                                                                                                                                                          |
| `/settings`            | `/config`  | Shows the settings and lets the user change them: provider profiles and API keys, model, reasoning effort, default mode, approval, consecutive mistake limit, and terminal shell. It also shows the data directory. "Save" writes the values to the data directory.               |
| `/condense`            | `/compact` | Condenses the context of the active task.                                                                                                                                                                                                                                         |
| `/help`                | none       | Shows the slash commands, the triggers, and the keys. The `?` trigger shows the keys, as in CLI v1.                                                                                                                                                                               |
| `/exit`                | `/quit`    | Stops the active task, saves it, and exits.                                                                                                                                                                                                                                       |

Rules:

- `/model`, `/mode`, and `/approval` change the active session only. `/settings` changes the saved defaults.
- `/model`, `/mode`, `/approval`, `/new`, and `/resume` are not available while the agent runs. The TUI shows a message, as CLI v1 does for `Ctrl+M`. Press `Esc` to stop the agent first.
- A built-in command takes precedence over a custom slash command with the same name, as `/new` does in CLI v1. The TUI shows a warning for the custom command.
- The built-in commands are for the TUI only. In `--print` and `--stdin-prompt-stream` modes, CLI v2 sends slash commands in a prompt to the agent, as CLI v1 does.
- In ACP mode, the available commands update contains only the slash commands of the agent. The client uses `session/set_mode` to switch the mode.

#### Input triggers and keys

| Trigger or key | Action                                                                        | Source        |
| -------------- | ----------------------------------------------------------------------------- | ------------- |
| `/`            | Shows the slash commands.                                                     | CLI v1        |
| `@`            | Shows files and folders to mention.                                           | CLI v1        |
| `!`            | Shows the modes.                                                              | CLI v1        |
| `#`            | Shows the task history. Select a task to resume it.                           | CLI v1        |
| `?`            | Shows the keys.                                                               | CLI v1        |
| `Shift+Enter`  | Adds a new line.                                                              | CLI v1        |
| `Tab`          | Moves the focus between the input and the message list.                       | CLI v1        |
| `Ctrl+M`       | Switches to the next mode.                                                    | CLI v1        |
| `Ctrl+T`       | Shows or hides the todo list.                                                 | CLI v1        |
| `Esc`          | Closes a picker or the todo list. When the agent runs, stops the active turn. | CLI v1        |
| `Ctrl+C`       | Closes a picker. Otherwise, press it two times to exit.                       | CLI v1        |
| `Shift+Tab`    | Toggles the approval between `all` and `ask`.                                 | New in CLI v2 |

### ACP mapping

| ACP                          | Zoo Code                                                                                            |
| ---------------------------- | --------------------------------------------------------------------------------------------------- |
| `initialize`                 | Reads the client capabilities. Selects the ACP or Node host implementations.                        |
| `session/new`                | Creates a task with the client `cwd` and MCP servers.                                               |
| `session/load`               | Resumes a task from history.                                                                        |
| `session/prompt`             | Starts a task or sends a message to the active task.                                                |
| `session/cancel`             | Aborts the active turn.                                                                             |
| `session/request_permission` | Comes from tool, command, and MCP asks.                                                             |
| `session/update`             | Comes from agent events: message chunks, reasoning chunks, tool calls, and the todo list as a plan. |
| `session/set_mode`           | Switches the Zoo Code mode.                                                                         |
| Available commands update    | Comes from slash commands.                                                                          |

### Storage

CLI v1 keeps its data in two directories:

| Path                                         | Content                                                                                 |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| `~/.roo/cli-settings.json`                   | CLI settings (`mode`, `provider`, `model`, and the other keys in "Changes from CLI v1") |
| `~/.roo/cli-history.json`                    | Prompt input history of the TUI                                                         |
| `~/.vscode-mock/global-storage/`             | The `vscode-shim` global storage: task folders, global state, and provider profiles     |
| `~/.vscode-mock/global-storage/secrets.json` | API keys, in a plain JSON file                                                          |

The VS Code extension keeps task folders in the VS Code global storage folder. It keeps settings in the VS Code state database and API keys in the OS secret store. CLI v2 cannot read the VS Code state database or the secrets that VS Code keeps. An extension settings export file moves the settings to CLI v2. See "Import".

#### Data directory

The default data directory is `~/.zoo`. `--data-dir <path>` sets a different directory.

| Path                                    | Content                                                                                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `~/.zoo/cli/`                           | The installed CLI v2. Only the installer and `upgrade` write to this folder. `--data-dir` does not move it.                              |
| `~/.zoo/storage/`                       | The agent storage, in the layout of the extension global storage: `tasks/<taskId>/` with `history_item.json`, `settings/`, and `cache/`. |
| `~/.zoo/storage/global-state.json`      | The global state, with the keys and values of the extension global state (`globalSettingsSchema`), as JSON.                              |
| OS secret store, service `zoo-code-cli` | API keys and provider profiles, with the secret keys of the extension (`SECRET_STATE_KEYS` and the provider profiles key).               |
| `~/.zoo/secrets.json`                   | Only when no OS secret store is available. The file has `0600` permissions. CLI v2 writes a warning when it uses this file.              |
| `~/.zoo/prompt-history.json`            | The prompt input history of the TUI, in the format of the CLI v1 `cli-history.json`.                                                     |

Rules:

- The agent code reads the same keys and folders as in the extension. It does not need a CLI-specific path or key.
- CLI v1 and CLI v2 do not share files. CLI v1 data comes into CLI v2 only through `import`.
- The `SecretStore` implementation in `packages/host-node` uses `@napi-rs/keyring`. It uses the macOS Keychain, the Windows Credential Manager, or the Linux Secret Service.
- Environment variables and flags give API keys without the secret store, for example in CI.

#### Import

`zoo import history` and `zoo import settings` copy data from CLI v1 or from the VS Code extension into the data directory.

| `--from` value     | `import history` reads                                                                     | `import settings` reads                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli-v1` (default) | `~/.vscode-mock/global-storage/tasks`                                                      | `~/.roo/cli-settings.json`, and the provider profiles, global state, and `secrets.json` in `~/.vscode-mock/global-storage`. See "Changes from CLI v1" for the key changes. |
| `vscode`           | The Zoo Code extension folder `zoocodeorganization.zoo-code` in the VS Code global storage | Not available. CLI v2 cannot read the VS Code state database or the OS secret store. Use an export file.                                                                   |
| `roo-code`         | The Roo Code extension folder `rooveterinaryinc.roo-cline` in the VS Code global storage   | Not available. Use an export file.                                                                                                                                         |
| A path             | A storage folder that contains `tasks/`                                                    | A settings export file from the extension ("Export settings"), with `providerProfiles` and `globalSettings`                                                                |

For `vscode` and `roo-code`, CLI v2 looks in the default VS Code user data folder for each OS. For VS Code Insiders, VSCodium, or other editors, give the path.

Rules:

- The import copies files. It does not change or remove the source.
- `import history` uses the same checks as `importRooTaskHistory.ts`: it validates `history_item.json` with `historyItemSchema` and rejects unsafe task IDs. Move the shared part of this code to the agent package, so that the extension and CLI v2 use one implementation.
- `import settings` uses `validateSettingsImport` from `@roo-code/agent/core/config/validateSettingsImport`. It writes API keys and provider profiles to the secret store, not to a file.
- The import does not replace a task or a profile that has the same ID or name. `--overwrite` replaces it.
- `--dry-run` shows what the import will copy, and does not write.
- The import writes a summary: the number of items found, imported, and skipped. It exits with `1` if an error occurs.
- When the TUI starts and the data directory has no tasks, and CLI v1 or extension data is available, the TUI offers to import it.

### Packaging

CLI v2 is a Node package with a bundled build, as CLI v1 is. A separate release tag keeps it apart from CLI v1 releases. Self-contained binaries are a later option.

## TUI alternatives

CLI v2 uses Ink. OpenTUI is a possible later frontend. OpenTUI calls a native Zig library through `bun:ffi`. Node 26 has an experimental FFI option.

Problems with OpenTUI on Node today:

1. OpenTUI uses the `bun:ffi` API. The Node FFI API is different. We must keep an adapter or a fork of OpenTUI. OpenTUI is at version 0.x and changes often.
2. Users must start Node with `--experimental-ffi`. A shebang with `env -S` does not work on all systems. Windows does not use shebangs. We must ship a launcher.
3. An experimental API can change in a minor Node release.
4. The repository uses Node 22. CLI v1 needs Node 20 or later. OpenTUI on Node needs Node 26 or later.
5. We must ship the native library for each platform and architecture.
6. The renderer calls JavaScript from native code often. A new FFI can be slow or unstable for this use.

How we keep the option open:

- The TUI renders agent events only. It does not call the agent directly.
- Keep the TUI layer thin. A second frontend must not need changes in `@roo-code/agent` or `@roo-code/host`.

Decision point: after Phase 2, when the agent event contract exists, do a time-boxed spike. The spike runs OpenTUI on Node 26 with `--experimental-ffi` on macOS, Linux, and Windows. Use OpenTUI only if the spike passes and the Node FFI is stable. Another option is a separate Bun-compiled OpenTUI binary.

## Phases

Each phase is a set of small pull requests. Each pull request keeps the extension behavior the same.

### Phase 0: Guards

Work:

1. Add a script that computes the `Task.ts` import closure and lists the files that import `vscode`. Record the list in a baseline file. CI fails when a new file imports `vscode`. CI also fails when a baseline file no longer imports `vscode`, so the baseline only gets smaller. Done: `scripts/check-vscode-closure.ts` and `scripts/vscode-closure-baseline.json`.
2. Add an ESLint `no-restricted-imports` rule for `vscode` in the agent folders. Record the current violations in `src/eslint-suppressions.json`. The counts must not increase. Done: the rule covers `api`, `core` (without `core/webview`), `i18n`, `integrations`, `services`, `shared`, `utils`, and `workers`, without tests. It also blocks type-only imports. The baseline has 88 files.
3. Record a baseline of the extension E2E smoke tests and the CLI v1 integration cases. Done:
    - Extension E2E: the "E2E Tests (Mocked)" workflow runs on each pull request and in the merge queue. Merge queue run 48893131129 on `6708aeff6` passed the mocked E2E tests and the mocked restart-persistence test.
    - CLI v1: the integration cases used the real OpenRouter API and no CI job ran them. The runner now uses a mock model (`apps/cli/scripts/integration/lib/mock-llm.ts`) when no `OPENROUTER_API_KEY` is set or `USE_MOCK=true`. A preload sends OpenRouter API requests to the mock, so CLI v1 code does not change. The Code QA job "CLI v1 integration (mock model)" runs 9 of the 15 cases.
    - The first mock run found that CLI v1 did not start since `1ad8f528d` (2026-08-21). The extension called `vscode.env.onDidChangeTelemetryEnabled`, and `@roo-code/vscode-shim` did not have it. The shim now has it.
    - Known CLI v1 defect: a follow-up message sometimes gets a result but no user event in the stream output. The defect is intermittent. A delay in the mock answers does not change it, so the cause is in CLI v1. The runner skips the 6 cases that check this event: `cancel-message-recovery-race`, `create-with-session-id-resume-loads-correct-session`, `followup-after-completion`, `followup-completion-ask-response`, `followup-completion-ask-response-images`, and `followup-during-streaming`. Remove a case from `KNOWN_CLI_V1_DEFECTS` in `apps/cli/scripts/integration/run.ts` when the defect is fixed.
4. Get maintainer approval for this plan.

Exit: CI runs the closure check, the lint rule, and the CLI v1 integration cases.

### Phase 1: Simple host services

Work:

1. Create `packages/host` with `ConfigReader`, `HostEnvironment`, `Notifier`, `WorkspaceAccess`, `FileWatcherFactory`, `StateStore`, and `SecretStore`.
2. Add the VS Code implementations in the extension.
3. Change the agent files to use the interfaces. Some leaf utilities (for example, `getWorkspacePath`) have many callers. For these, use a host registry that activation sets. Remove the registry in a later step.

Progress:

- `ConfigReader` and `HostEnvironment` are in `packages/host`. The host registry is `src/host/index.ts`. `activate()` sets the VS Code host from `src/host/vscode.ts` before all other work. CLI v1 runs `activate()`, so it gets the same host through the shim.
- These files now read settings and `appRoot` through the host, and do not import `vscode`: `ExecuteCommandTool.ts`, `NewTaskTool.ts`, `AttemptCompletionTool.ts`, `Task.ts`, `timeout-config.ts`, `importRooTaskHistory.ts`, `get-embedding-batch-size.ts`, `ripgrep/index.ts`, `list-files.ts`, and `file-search.ts`. The closure baseline went from 101 to 91 files. The lint suppressions went from 88 to 78 files.
- `src/vitest.setup.ts` sets the VS Code host on the `vscode` mock of each test file, so the tests did not change. New tests can use `createTestHost` from `src/test-utils/host.ts`.
- `Notifier` has `showInformationMessage`, `showWarningMessage`, `showErrorMessage`, and `withProgress`. The message functions have the same arguments and results as the VS Code functions. These files show messages through the host: `ShadowCheckpointService.ts`, `storage.ts`, `core/checkpoints/index.ts`, `CustomModesManager.ts`, `McpHub.ts`, `McpOAuthClientProvider.ts`, `zoo-gateway.ts`, and `zoo-code-auth.ts`. `ShadowCheckpointService.ts` and `storage.ts` do not import `vscode` now. The other files also need interfaces that are not done yet.
- `promptForCustomStoragePath` moved from `utils/storage.ts` to `activate/registerCommands.ts`. It is a VS Code command with an input box and a settings write, so it stays in the extension.
- The VS Code UI code (`importExport.ts`, `image-handler.ts`, `open-file.ts`, `MarketplaceManager.ts`, and the diagnostics commands) still calls `vscode.window` directly. It is extension UI, so it does not get a host interface. Phase 2 and Phase 3 (`EditorBridge`) remove it from the agent closure.
- `WorkspaceAccess` has `folders`, `getFolder`, `getActiveFolder`, `asRelativePath`, and `onDidChangeFolders`. These files now get the workspace folders through the host: `utils/path.ts` (`getWorkspacePath` and `getWorkspacePathForContext`), `utils/pathUtils.ts`, `utils/git.ts`, `CodebaseSearchTool.ts`, `code-index/orchestrator.ts`, `CustomModesManager.ts`, `McpHub.ts`, `FileContextTracker.ts`, and `SimpleInstaller.ts`. The first five do not import `vscode` now.
- `WorkspaceAccess` does not have `workspace.fs` yet. Only editor, terminal, and code index cache code use it. `commandScope.ts` (settings for each folder) and `code-index-manager-registry.ts` (VS Code `Uri` objects) still use the VS Code workspace API.
- The registry keeps the host on `globalThis`, so a test that calls `vi.resetModules()` sees the same host.
- Before this work, the test setup loaded `utils/path.ts` before the `vscode` mock of each test file, so `getWorkspacePath` always read the default mock, which has no folders. Now it reads the mock of the test file. Two specs depended on the old behavior. `scanner.spec.ts` now sets a test host without folders. `Task.spec.ts` keeps the old `getWorkspacePath` result through a mock. Eight `Task.spec.ts` cases fail when the task working directory is another folder. Fix them in a separate change.
- `FileWatcherFactory` makes a `FileWatcher` for a glob pattern, or for a glob pattern relative to a base folder. The listeners get the absolute file path, not a VS Code `Uri`. `combineDisposables` in `src/host/index.ts` replaces `vscode.Disposable.from`. These files now watch files through the host: `RooIgnoreController.ts`, `FileContextTracker.ts`, `SkillsManager.ts`, `McpHub.ts`, and `CustomModesManager.ts`. The first four do not import `vscode` now. `CustomModesManager.ts` also needs `StateStore`.
- `McpHub.ts` and `SkillsManager.ts` do not start watchers when `NODE_ENV` is `test`. Before, they also did not start watchers when `vscode.workspace.createFileSystemWatcher` did not exist. The host always has a watcher factory, and the CLI v1 shim has this function, so the second check is removed.
- `code-index/processors/file-watcher.ts` (it also uses `EventEmitter`, `workspace.fs`, and `ExtensionContext`) and `WorkspaceTracker.ts` (editor tabs) still use VS Code watchers.
- `StateStore` and `SecretStore` have the semantics of the VS Code `Memento` and `SecretStorage`. `HostStorage` has `globalState`, `workspaceState`, `secrets`, and `globalStorageUri`. A `vscode.ExtensionContext` is a `HostStorage`, so the extension gives its context without an adapter. These files now take a `HostStorage` and do not import `vscode`: `ProviderSettingsManager.ts`, `CustomModesManager.ts`, `shared/modes.ts`, `prompts/sections/modes.ts`, `prompts/system.ts`, `globalContext.ts`, the Kimi Code and OpenAI Codex OAuth files, `SecretStorageService.ts`, `zoo-code-auth.ts`, `McpServerManager.ts`, `SimpleInstaller.ts`, and the code index `service-factory.ts`, `semble/provider.ts`, `cache-manager.ts`, and `interfaces/file-watcher-factory.ts`. The other code index files also take a `HostStorage`, but still use VS Code `Uri` objects.
- `HostEnvironment` has `language`. `prompts/system.ts` reads it.
- `cache-manager.ts` read the cache file with `vscode.workspace.fs` and wrote it with Node `fs`. It now also reads it with Node `fs`.
- `ContextProxy.ts` stays on `vscode.ExtensionContext`. It also uses `extensionUri`, `extensionPath`, `extensionMode`, `extension`, and `logUri`. Phase 2 decides its place.
- The closure baseline is 64 files. The lint suppressions are 51 files.
- Status: the Phase 1 work is done. The unit tests and the CLI v1 integration cases pass. The E2E smoke tests run in CI.

Exit: The closure count goes down. Extension unit tests and E2E smoke tests pass without changes to expected behavior.

### Phase 2: `TaskHost` and agent events

Work:

1. Define `TaskHost` from the 37 call sites.
2. Make `ClineProvider` implement `TaskHost`.
3. Define the agent event types in `@roo-code/host`.
4. Change `Task` to emit events. Add the adapter that changes events into webview messages.
5. Run `pnpm lifecycle:model-check` and `pnpm test`.

Exit: `Task.ts` does not refer to the `ClineProvider` type. The webview protocol is the same.

Progress:

- `TaskHost` is in `packages/agent/core/task/TaskHost.ts`. It is in the agent code, not in `@roo-code/host`, because its types (`Task`, `McpHub`, `SkillsManager`, `TaskHistoryStore`) are agent types.
- `TaskHost` has the members that `Task.ts`, the tools, `build-tools.ts`, `FileContextTracker.ts`, `presentAssistantMessage.ts`, `getEnvironmentDetails.ts`, the checkpoints, and `DiffViewProvider.ts` use: settings (`getState`, `contextProxy.getValue`), services (`getMcpHub`, `ensureMcpHub`, `getSkillsManager`), task history, mode and profile changes, delegation. It has no webview methods. `convertToWebviewUri` stays until Phase 3 adds `EditorBridge`.
- `ensureMcpHub` is new. It replaces the `McpServerManager.getInstance(provider.context, provider)` call in `Task.ts`.
- `contextProxy` has only `getValue` and `globalStorageUri`. `ExecuteCommandTool.ts` reads the stored `destructiveCommandGuardEnabled` value without the `getState()` default, so the tool keeps this read.
- `ClineProvider` implements `TaskHost`, so the compiler checks the contract. `getState()` returns `TaskHostState`.
- `Task.ts`, `build-tools.ts`, `ExecuteCommandTool.ts`, and `FileContextTracker.ts` use `TaskHost` and do not import `ClineProvider`. Item 1 and item 2 are done. The `(provider as any)` cast for `delegateParentAndOpenChild` is removed.
- `McpHub.ts` and `McpServerManager.ts` use `McpHubHost` (`services/mcp/McpHubHost.ts`). `SkillsManager.ts` uses `SkillsManagerHost` (`services/skills/SkillsManagerHost.ts`). `workspace-indexing-enablement-manager.ts` uses `IndexingEnablementHost`. `ClineProvider` implements `McpHubHost` and `SkillsManagerHost`.
- No import path goes from `Task.ts` to `ClineProvider.ts` now. The agent closure went from 638 to 556 files. The files that import `vscode` went from 64 to 34. The webview layer, `activate/`, the cloud package, and the UI files that Phase 1 did not change (`importExport.ts`, `image-handler.ts`, `MarketplaceManager.ts`, `WorkspaceTracker.ts`, the diagnostics commands) are not in the closure now. `ClineProvider.ts` imports `vscode`, so the closure check fails if an agent file imports it again.
- The agent event types are in `packages/host/src/events.ts`: `AgentEvent` and `AgentEventSink`. Each event has the task ID. `@roo-code/host` now depends on `@roo-code/types` for `ClineMessage` and the execution status types.
- `TaskHost` extends `AgentEventSink`. `Task.ts`, `ExecuteCommandTool.ts`, `UseMcpToolTool.ts`, and the checkpoints call `emitAgentEvent`. They do not call `postMessageToWebview` or `postStateToWebview*`. Item 3 and item 4 are done.
- `deliverAgentEvent` in `src/core/webview/agentEventAdapter.ts` changes each event into the webview call that the task made before. `ClineProvider.emitAgentEvent` calls it. The adapter starts the webview call before it returns, so the order and the timing of the updates do not change. The webview protocol does not change. The adapter spec examines the message for each event type.
- `task.aborting` is the event for the state flush in `abortTask`. `ask.pending` is the event for the flush after an unanswered ask. Both events flush the throttled state post.
- Tests give a provider double the `emitAgentEvent` method with `withAgentEvents` (`src/test-utils/agentEvents.ts`). The method sends the events through the real adapter, so the old assertions on webview calls stay.
- `McpHubHost` and `IndexingEnablementHost` still have `postMessageToWebview`. A later phase changes them to events when CLI v2 needs their messages.
- The closure has 557 files. `events.ts` is the new file. The files that import `vscode` stay at 34.

### Phase 3: Editor, terminal, diagnostics, providers

Work:

1. Add `EditorBridge`. The VS Code implementation uses `DiffViewProvider`. The headless implementation uses direct save.
2. Add `DiagnosticsProvider`. The headless implementation returns no diagnostics.
3. Add `TerminalFactory`. Move `TerminalRegistry` behind it. The factory accepts a shell path, for `--terminal-shell`.
4. Add the `ProviderRegistry` hook. Register `vscode-lm` and `github-copilot` from the extension.
5. Add `UrlOpener` for OAuth in `zoo-gateway.ts` and `McpOAuthClientProvider.ts`.
6. Remove the `ROO_CLI_RUNTIME` branches when a host setting can replace them. Keep CLI v1 behavior.

Exit: The closure check finds no `vscode` import outside the VS Code host folders.

### Phase 4: Package extraction

The extension loads `Task` from `@roo-code/agent` and the API handlers from `@roo-code/providers`. The extension supplies VS Code services at activation. The tests in `src` use the package exports and the extension test harness.

The agent exports `validateSettingsImport` from `core/config/validateSettingsImport` and `importRooTaskHistory` from `core/task-persistence/importRooTaskHistory`. The extension selects the storage folders and passes them to the importer.

Work:

1. Move `src/api` to `packages/providers`.
2. Move the agent folders to `packages/agent` in batches, one folder group in each pull request. Use `git mv` to keep history.
3. Update the extension build, the lifecycle model-check scripts, the documents that name moved paths, `AGENTS.md`, and the path keys in `src/eslint-suppressions.json`.
4. Build the VSIX and run a smoke test after each batch.
5. Split the validation and sanitization in `src/core/config/importExport.ts` from its `vscode`, `ContextProxy`, and i18n parts. Move the split part to the agent package.
6. Change `src/core/task-persistence/importRooTaskHistory.ts` to get its source folders as a parameter, not from `getHost()` and `getStorageBasePath`. Move it to the agent package.

Items 5 and 6 let CLI v2 use the same import code as the extension.

Exit: The extension builds from the packages. All tests pass. A maintainer reviews the bundle size change.

Risk: Large moves cause conflicts in open pull requests. Plan the batches with the maintainers.

### Phase 5: CLI v2

Phase 5 has four parts. Each part is one commit.

#### Phase 5.0: Shared CLI contracts

Work:

1. Move the JSON event types in `apps/cli/src/types/json-events.ts` to `@roo-code/types`.
2. Move the CLI default model constant in `apps/cli/src/types/constants.ts` to `@roo-code/types`.
3. Move the CLI v1 settings schema (`CliSettings` in `apps/cli/src/types/types.ts`) to `@roo-code/types`, so that `import settings` can read `cli-settings.json`.

CLI v1 uses the moved definitions. Its behavior does not change. This part can start now.

Exit: The CLI v1 tests and integration cases pass.

#### Phase 5a: Headless CLI

Work:

1. Create `apps/cli-v2` and `packages/host-node`. `packages/host-node` has the Node host services: `StateStore` on `~/.zoo/storage/global-state.json`, and `SecretStore` on the OS secret store with the `0600` file fallback.
2. Add `LocalRuntimeHost`. It has:
    - a task state snapshot. `task.updated`, `messageQueue.changed`, and `mcpTools.changed` have no data. The TUI and ACP read the todo list, the mode, the approval, the queue, and the token usage from the snapshot;
    - a session settings layer over `getState()`. `/model`, `/mode`, `/approval`, `Shift+Tab`, and ACP `session/set_mode` change this layer only.
3. Add the flags, `--print`, `--output-format`, `--stdin-prompt-stream`, and the `list` commands.
4. Add the data directory, session resume, and continue.
5. Add provider settings for all providers, with environment variables and flags.

Exit: The CLI v1 integration cases pass against `zoo` in stdin stream mode. A parser test gives the same result for a set of CLI v1 command lines with the CLI v1 and CLI v2 parsers.

#### Phase 5b: TUI

Work:

1. Add the TUI with the slash commands, input triggers, and keys in "Interactive mode".

This part can start now with a fake agent event stream. It uses `LocalRuntimeHost` when Phase 5a is complete.

Exit: TUI component tests cover each slash command, trigger, and key.

#### Phase 5c: Import

Work:

1. Add `import history` and `import settings`, with the sources in "Import".
2. Add the import offer when the TUI starts and the data directory has no tasks.

Exit: Tests import fixtures of CLI v1 storage, extension storage, and an extension export file.

### Phase 6: ACP

Work:

1. Add `--acp` with `@agentclientprotocol/sdk`.
2. Add the ACP implementations of `WorkspaceAccess`, `EditorBridge`, and `TerminalFactory`.
3. Map asks to permission requests, and agent events to session updates.

Exit: An ACP client can create a session, send prompts, approve tools, cancel, and load a session.

### Phase 7: Parity and release

Work:

1. Check each row of the included features table. Record the result.
2. Check the command line against "Command line" and `cli-v2-comparison.md`. Record the result.
3. Write user documentation.
4. Add the install script for `~/.zoo/cli` and the release channel that `upgrade` uses.
5. Publish a preview release with its own tag.

Exit: Maintainers approve the parity checklist.

### Later

- A hub daemon behind `RuntimeHost`.
- `@problems` through LSP, and terminal content through ACP.
- Marketplace in the CLI.
- A CLI v1 removal plan.
- An OpenTUI frontend, after the spike in "TUI alternatives".

## Test strategy

Follow the test placement rules in `AGENTS.md`:

- Host interfaces and adapters: package unit tests.
- The event adapter in `ClineProvider`: unit tests that compare the webview messages before and after the change.
- `Task` with a fake `TaskHost`: integration tests in `packages/agent`.
- CLI v2 output, stdin stream, and ACP: package tests with a fake runtime host, and a small set of process-level integration cases.
- Extension behavior: the current extension E2E smoke tests. Add an E2E test only when a lower layer cannot show the failure.

## CLI v1 compatibility

- CLI v1 stays in `apps/cli`. It keeps the `vscode-shim` package and loads the extension bundle.
- Phases 1 to 4 change the inside of the extension. CI runs the CLI v1 integration cases in each phase.
- CLI v1 gets bug fixes only. New features go to CLI v2.
- Maintainers decide when to deprecate CLI v1. A suggested condition is CLI v2 parity and one release cycle without major defects.

## Risks

| Risk                                                                        | Mitigation                                                                                                    |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Extension behavior changes during the extraction                            | Small pull requests, the closure check, E2E smoke tests, and an event adapter that keeps the webview protocol |
| Conflicts with the task lifecycle and run-state work                        | Agree on `TaskHost` with the owners of the lifecycle documents before Phase 2                                 |
| Large file moves break open pull requests                                   | Move in batches at agreed times                                                                               |
| Configuration has two sources of truth                                      | `ConfigReader` reads from one source in each host. Document the key names.                                    |
| Headless file edits skip the diff review that the user sees in VS Code      | Show text diffs in the TUI and send diffs in ACP tool call updates                                            |
| CLI v1 breaks because of extension changes                                  | Run the CLI v1 integration cases in CI in each phase                                                          |
| No OS secret store, for example on a Linux server, in a container, or in CI | Use the `0600` file fallback with a warning. Environment variables and flags still give API keys              |
| The native keyring module does not install on a platform                    | Use a module with prebuilt binaries. Test the install on each supported platform before the preview release   |

## Open questions

1. The binary name is closed: `zoo`. Open: does the package name stay in the `@roo-code/` scope?
2. Closed: the data directory is `~/.zoo` by default. `--data-dir` sets a different directory. CLI v2 imports history and settings with `import history` and `import settings`. See "Storage".
3. Closed: CLI v2 keeps secrets in the OS secret store. If no OS secret store is available, it uses a file with `0600` permissions. See "Storage".
4. Closed: CLI v2 approves all actions by default, as CLI v1 does. `-a, --require-approval` asks for approval. See "Command line".
5. Do maintainers want ADRs for the package layout and the `TaskHost` contract?
6. Which ACP protocol version is the minimum?
7. Do we want a second TUI frontend (OpenTUI)? If yes, does it run on Node FFI or as a Bun binary?
