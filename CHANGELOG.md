# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Maintenance

This changelog is maintained manually by the Open-Agents maintainers
(@DivyashreeR008 and the Open-Agents community). It is reviewed monthly and
refreshed each season alongside the project roadmap (see ROADMAP.md).
Contributors should add an entry to the `[Unreleased]` section as part of any
PR that ships a user-facing change, linking to the related issue or pull
request. Release tagging steps are documented in RELEASING.md; fully automated
changelog tooling is planned but not yet in place (see ROADMAP.md, section 6).

## [Unreleased]

### Fixed

- Added a central browser storage key registry (`src/lib/storageKeys.js`) with uniqueness, cross-store shadowing, and naming-convention validation (`oa_<snake_case>`), documented grandfathered legacy names in `docs/STORAGE.md`, and wired `src/lib/storageCleanup.js` directly to it so active keys (`oa_marketplace_reports`, `oa_search_history_v1`, `oa_run_notification_privacy`) are no longer dropped during cleanup (#273).
- Long unbroken model output and error messages now wrap within automation notification emails while preserving line breaks and safe HTML escaping (#96).
- Batch mode now says why an uploaded file was not loaded: a CSV with a quote that is never closed (with its line number), a file with no items, or a file the browser cannot read. Before, an unclosed quote silently merged every later row into one item (#90).
- Collection counts now use one shared definition on the sidebar, collection list, collection detail view, and pickers: stored IDs occupy capacity, while IDs that no longer match a catalogue agent are identified once and explained as unavailable instead of being counted as runnable agents (#148).
- A runner input shows one token estimate instead of two different numbers for the same text: the characters-divided-by-four figure is gone, and the remaining estimate says which text it covers. Request totals stay in the cost estimate, and reported provider usage is still labelled separately (#7).
- With the app open in more than one tab, a scheduled automation runs once: only one tab checks the schedule at a time (Web Locks API, with a renewed localStorage lease where it is missing), and each automation is read again from storage just before it is checked, so a run or an edit made in another tab is respected (#107).
- The create/edit automation dialog is now a labelled modal dialog: focus moves in when it opens, stays inside, Escape closes it and focus returns to the control that opened it; its email toggle now has a name. Tests cover both scheduling dialogs (#97).
- Standardize missing API key messages and show where to add or re-enter the key (#2687).
- The sidebar no longer crashes on an unusable saved category state, and a move message keeps its full time after a second drop (#602).
- Require per-image consent before loading Markdown images in generated and saved output, including battle results (#302).
- A slow Gemini model lookup can no longer change the selected model after the provider or API key has changed (#596).
- Workflow failures can retry only the failed step and later steps while reusing finished outputs, and workflows can resume from a chosen step after editing the input; the controls state which steps are reused and which run again (#81).
- Clearing or deleting saved prompts or recent runs now says which copies remain in the other store and can delete them too; this is off by default and favorite prompts are kept (#267).
- Selecting a model that is not in the provider's known list is now rejected visibly before a run, schedule, or automation is saved instead of silently falling back to a different model. Runtime provider models such as fetched Gemini models share the single list in `src/lib/resolveAgentModel.js` (#120).
- Streaming runs now use the token usage providers report instead of a characters / 4 estimate. OpenAI streams request usage with `stream_options`, the Anthropic, Gemini and OpenRouter usage events are read, and `streamAgent` returns `usage` in the same shape as `runAgent`. Session spend and run history record whether counts were reported or estimated, and the spend views say which runs use estimates (#35).
- Analytics marks new history imports, preserves recorded metadata and shows unknown coverage separately from provider/category percentages; older unmarked origins remain unknown (#285).
- A workflow checks the API key of every step it is about to run before starting, so a missing or expired key for a later provider no longer fails the run after earlier steps were paid for (#79).

### Changed

- Persist growing feature datasets (history, analytics, execution traces, scheduler jobs/results, automations, prompt history, collections, local workflows, marketplace listings/drafts/votes/reports, and ratings) per record via IndexedDB (`open-agents-data`) with an atomic per-record `localStorage` fallback instead of re-serializing entire datasets on every change ([#327](https://github.com/DivyashreeR008/Open-Agents/issues/327)).
- Distinguish reported, estimated and unknown run costs in the spend popup, including missing usage and legacy amounts; disclose estimates and omissions in retained-run totals ([#297](https://github.com/DivyashreeR008/Open-Agents/issues/297)).

### Added

- The Compare agents filter has a clear button: it appears once the field holds text, empties the field in one action, restores every candidate, and returns focus to the field when used from the keyboard (#2775).
- Catalogue search now looks at input field labels and placeholders, example inputs, and instructions as well as names and descriptions. Results are ranked so name matches appear first, one-character letter or digit queries only match at word starts, and cards explain which descriptive field matched (#64).
- Read-only Settings storage usage with per-feature UTF-16 size estimates, largest consumers, early planning warnings, and a separately labelled browser origin-wide quota estimate ([#264](https://github.com/DivyashreeR008/Open-Agents/issues/264)).
- The Recent strip on the catalogue keeps the last 20 opened agents instead of 5. It previews six, expands to the full trail with per-entry removal and a clear action, and states that the trail lives in this browser (#251).
- Settings can export the whole workspace to one JSON file: favorites, collections, recent agents, run and prompt history, automations, marketplace activity, ratings, analytics, workflows, and preferences are grouped by area and stamped with a schema version. Provider keys and the encrypted automation vault are never included (#262).
- A running workflow can be stopped: **Stop workflow** aborts the step in progress, nothing after it runs, finished steps keep their output (copy and export still work), and the run is shown as stopped rather than failed. Leaving the page also stops it (#80).
- Device-local recent searches for the catalogue and global command palette, with explicit saving, scope/view replay, individual removal, clear all, and a shared ten-entry limit (#258).
- A Compare page (`/compare`) shows two or three agents side by side on the same attributes, in the order they were added, reachable from the compare button on catalogue cards and from each agent page (#257).
- Per-agent activity joins retained manual and scheduled outputs with visible trigger types and original run IDs, including conservative matching of older scheduler records (#299).
- Catalogue saved-key filter and per-agent key requirements that refresh on key changes and expiry (#259).
- Similar-name context in catalogue, collections, sidebar and global search, showing original IDs and distinguishing input metadata, with an advisory maintainer report (#260).
- Finished battles survive a reload: the arena and winner links restore the answers from this browser without calling any provider again. The 5 most recent battles are kept, without keys, prompts or inputs (#71).

- Accessibility statement, known limitations, and barrier reporting guidance linked from the About resources and support documentation (#358).
- Global command palette accessible via Ctrl/Cmd+K to jump directly to agents, collections, workflows, and settings pages (#473).
- Changelog maintenance process documented; entries are added as changes ship.
- Release and tagging policy (`RELEASING.md`), release notes template and generated release notes configuration (`.github/release.yml`).
- Collections can be exported to a JSON file, imported back with a validated preview, and duplicated from the Collections page (#151).
- Imported marketplace drafts can now be listed, opened, completed, run and removed from `/marketplace/drafts` (#133).
- Route-level code-splitting verification, baseline chunk sizes documentation, and CI bundle size budget check (#477).
- Pre-commit hooks with Husky and lint-staged running ESLint and Prettier (#476).
- Documented merge requirements and quality gates in [MERGE_REQUIREMENTS.md](MERGE_REQUIREMENTS.md), covering automated CI status checks, codeowner review routing, branch freshness rules, failure surfaces, and process synchronization (#401).
- Scheduled automations now detect runs that were due while the app was closed. They are recorded in the history as missed (or skipped, when the app was open but a run could not start), shown in a notice on the Automations page, and each automation has a setting for what to do about them: run once (the previous behaviour), catch up with up to 3 runs, or skip (#94).
- PWA Web App Manifest and Service Worker with offline caching for built static assets, update availability banner, and dark/light theme colors (#474).
- Workflow runs are now traced: the runner lists this workflow's recent runs with per-step inputs, outputs, durations and errors, kept in this browser (latest 20 across all workflows), with an action to clear them all. Automations are not traced (#91).

### Changed

- Automation key vault records are now versioned per key: older bare-ciphertext entries are read and wrapped without being decrypted, an unreadable record drops only its own key with a typed log (no key material), and a record from a newer version is kept untouched (#2706).
- Scheduled-run browser notifications are private by default; Settings offers an explicit detailed-content opt-in with lock-screen privacy guidance (#306).

### Deprecated

- None.

### Removed

- None.

### Fixed

- Marketplace listings now store a sanitized snapshot of the complete agent definition. Imported drafts keep their inputs, model, default provider, example inputs, and output settings, and can run even if the source agent is later removed (#171).
- A reply that is not valid JSON no longer crashes a run, and network failures in Safari and Firefox show the same connection message as in Chrome (#606).

### Security

- None.

## [1.0.0] - Q1 2026 (Advanced Modes & Tooling)

### Added

- Battle Mode arena for side-by-side agent and model comparison
  (`BattleModeLanding`, `BattleModeSetup`, `BattleModeArena`, `BattleModeWinner`).
- Multi-agent workflows: `WorkflowLibrary`, `WorkflowBuilder`, `WorkflowDetail`,
  `WorkflowRunner` plus the `WorkflowBuilder` canvas page.
- Automations and scheduled runs: `AutomationsPage`, `AutomationDetailPage`,
  scheduler engine, and `automationsService`.
- Agent collections: `CollectionsPage`, `CollectionDetailPage`,
  `CollectionAgentPicker`, `useCollections`.
- Marketplace page for discovering agents (`MarketplacePage`, `marketplace.js`).
- Analytics page with usage, run, and spend metrics (`AnalyticsPage`,
  `useAnalytics`, `useSessionSpend`, `useTokenCounter`).
- Settings page for API keys, favorites, prompt history, and recent agents
  (`SettingsPage`, `useApiKey`, `useFavorites`, `useHistory`, `usePromptHistory`,
  `useRecentAgents`).
- Voice input and output components (`VoiceInput`, `VoiceOutput`).
- Export utilities: batch export, Markdown export, PDF export
  (`exportBatch`, `exportMarkdown`, `exportPdf`).
- Agent ratings and run metrics (`agentRatings`, `useAgentRatings`,
  `useAgentRunMetrics`).
- Recommendation wizard components (`recommendation/`).
- Suite definitions and `SuitesPage` (`src/suites/`).
- 872+ specialized agent definitions across 33 categories, documented in
  `AGENTS.md` and loaded through the lazy `agent registry`
  (`src/agents/registry.js`, `src/agents/definitions/`).
- Vitest test suite across components, hooks, pages, and lib utilities, plus a
  smoke test for the built output.
- Accessibility foundations: `SkipToMainContentLink`, `ErrorBoundary`, focus
  management, and `prefers-reduced-motion` handling.

### Changed

- Agent definitions are lazy-loaded via Vite `import.meta.glob` to reduce the
  initial bundle size.

### Fixed

- Issue chooser help link now points to a working destination.

## [0.1.0] - Q3/Q4 2025 (Core Foundations)

### Added

- Initial open-source community setup: README, CONTRIBUTING, Code of Conduct,
  Security, Support, issue/PR templates, and CI workflows.
- `AGENTS.md` agent directory and `agent_proposal.md` proposal template.
- 200+ specialized agent directory with standard system prompts.
- Zero-storage client-side API key architecture (API keys never leave the
  browser; see SECURITY.md).
- Agent registry with lazy-loaded definitions and the category taxonomy
  (`src/agents/categories.js`).
