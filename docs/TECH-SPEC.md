# Arena OS UI v4 + Ultrafast Flow

## Goal

Replace the previous four-column, double-right-panel layout with a simple three-column IDE:

1. Left: workspace navigation and problem/review list.
2. Center: editor, statement, samples, notes, contest browser, logs.
3. Right: one unified KAI panel.

Remove the global top bar. Use a quieter light theme and local Apple SF Symbols for application icons.
The application surface uses one flat warm-paper palette; gradients and unrelated card tints are removed.

## Ultrafast

Add a second flow mode alongside the existing guided flow:

- `guided`: existing 7-step flow, or 8-step contest flow.
- `ultrafast`: two steps only, `解题` and `风格自检`.

Ultrafast must:

- Read, plan, implement, compile, and test in one agent turn.
- Keep the existing style and anti-cheat prompt inputs.
- Reuse the existing review prompt for the second step.
- Preserve pause, resume, stop, skip, file sync, and event envelopes.
- Persist the selected mode as `uiFlowMode`.

## Contest Browser

Add a built-in contest browser as a tab in the center workspace, alongside the editor. Both panels stay mounted when switching tabs so the web page, login state, and editor document state are preserved. The browser has no page heading; navigation, address, bind status, model selection, and AI extraction live in compact tool rows.

- Render remote sites in an Electron `<webview>` with `nodeIntegration: false`, no app preload, sandboxed context, HTTP(S)-only navigation, and denied permission requests.
- Persist login cookies in a dedicated browser partition.
- Present the browser with a normal Chrome user agent; the default Electron marker causes Cloudflare-backed contest pages to stall.
- Use Astryx `TabList`, `TextInput`, `Button`, `IconButton`, and `Dialog` for all browser chrome.
- Reuse the shared KAI model selector in the browser toolbar so AI extraction can change models without leaving the page.

### Submission hand-off

- Before opening the browser, flush the current editor state to SQLite.
- On every guest `dom-ready`, sync `sol.cpp` into the problem workspace and arm a page-side bridge.
- The bridge fills file inputs with a `File` named `sol.cpp` from the workspace when a submit/upload control is clicked, and fills on file-input click or form submit.
- The bridge never clicks submit automatically. Unsupported custom upload controls remain a manual fallback.

### AI problem extraction

- Capture bounded page text from the guest, then run a temporary no-tools Pi agent with the current provider/model.
- Treat page text as untrusted input and instruct the extractor to ignore page-level commands.
- Return only JSON with title, statement, data range, and samples.
- Show an editable preview before writing.
- Preserve an existing statement unless the user explicitly enables overwrite; write samples as `sample-1…N`.
- Samples are visible and editable from the editor's `样例` tab.

## Acceptance criteria

- No top bar and no second right-side entry.
- One KAI panel with one run control, one compact mode switch, one conversation area, and one composer.
- All app-visible icons are local SF Symbols exported from macOS.
- All browser chrome and sample-management controls use Astryx components.
- `vite build` passes.
- Electron smoke test covers guided/ultrafast state shape, problem editing, samples, KAI question flow, settings, provider manager, contest browser, AI preview, postmortem, and heart-rate pages.
- Existing IPC, database schema, compiler, provider, Pi session, and contest semantics remain intact except for the explicit flow mode and browser extensions.
