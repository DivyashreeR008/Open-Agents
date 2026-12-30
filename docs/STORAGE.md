# Browser storage

Open Agents is local-first. Unless optional Supabase configuration is present, the data described here stays in the browser on this device. Nothing in this document is sent to the project maintainers.

There are four storage surfaces:

- `localStorage` for durable preferences and feature data.
- `sessionStorage` for secrets that should disappear when the tab closes.
- IndexedDB for one non-exportable encryption key used by the automation vault.
- Supabase's own auth storage when the optional backend is configured.

## `localStorage` keys

| Key                                  | Written by                         | What it contains                                                                                                                                                             | How to clear it                                                                                     |
| ------------------------------------ | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `oa_storage_schema_version`          | Storage cleanup helper             | Schema version marker (`2`) indicating obsolete entries from earlier builds have been swept.                                                                                 | Clear site data.                                                                                    |
| `oa_automation_scheduler_lease_v1`   | Automations service                | Short-lived tab lease preventing duplicate background scheduler runs across open tabs.                                                                                       | Expires automatically or clear site data.                                                           |
| `OpenAgents_history`                 | Run history and recent-agent hooks | Completed agent runs, newest first.                                                                                                                                          | Clear History in the app, or clear site data.                                                       |
| `recentAgents`                       | Home and agent pages               | A short list of recently opened agent ids.                                                                                                                                   | Clear site data.                                                                                    |
| `OpenAgents_banner_dismissed`        | Home page                          | Whether the welcome banner was dismissed.                                                                                                                                    | Clear site data.                                                                                    |
| `OpenAgents_default_provider`        | Key settings                       | Provider id used when no key is chosen explicitly. Removed when its key is cleared.                                                                                          | Settings > Clear all keys, or clear site data.                                                      |
| `OpenAgents_key_meta`                | Key settings                       | Non-secret `savedAt` and `lastUsedAt` timestamps for saved API keys (no secret values stored).                                                                               | Clear the matching key, Clear all keys, or clear site data.                                         |
| `OpenAgents_battle_execution_mode`   | Battle mode setup and arena        | Preferred execution mode (`parallel` or `sequential`) for Battle Mode runs.                                                                                                  | Switch mode in Battle Mode, or clear site data.                                                     |
| `oa_favorites`                       | Favorites hook                     | Favourite agent ids.                                                                                                                                                         | Clear site data.                                                                                    |
| `oa_agent_collections`               | Collections hook                   | Collections, names, and ordered agent ids, including the default collection.                                                                                                 | Delete collections in the app, or clear site data.                                                  |
| `oa_prompt_history`                  | Prompt history hook                | Up to 100 recent prompts.                                                                                                                                                    | Clear prompt history, or clear site data.                                                           |
| `oa_ratings`                         | Agent ratings                      | Aggregated star ratings for agents.                                                                                                                                          | Clear site data.                                                                                    |
| `oa_rating_votes`                    | Agent ratings                      | Which agents this browser has rated.                                                                                                                                         | Clear site data.                                                                                    |
| `oa_run_rating_votes`                | Agent ratings                      | Per-run thumbs-up/down votes keyed by run id (`{ agentId, value }`).                                                                                                         | Clear site data.                                                                                    |
| `oa_analytics`                       | Analytics hook                     | Up to 500 local run events used by the analytics page.                                                                                                                       | Clear analytics in the app, or clear site data.                                                     |
| `oa_analytics_seeded`                | Analytics hook                     | One-time marker that history was already copied into analytics.                                                                                                              | Clear site data.                                                                                    |
| `oa_session_spend`                   | Session spend hook                 | Token counts and estimated spend for the current browser session.                                                                                                            | Reset session spend, close the tab after clearing, or clear site data.                              |
| `oa_marketplace_listings`            | Marketplace service                | Published agent listings, descriptions, prompts, and import counts.                                                                                                          | Delete listings, or clear site data.                                                                |
| `oa_marketplace_drafts`              | Marketplace service                | Draft listings that have not been published.                                                                                                                                 | Delete drafts, or clear site data.                                                                  |
| `oa_marketplace_votes`               | Marketplace service                | Ratings the browser has given to listings.                                                                                                                                   | Clear site data.                                                                                    |
| `oa_marketplace_reports`             | Marketplace report service         | One moderation concern report per reported listing id (`{ listingId, reason, details, reportedAt }`).                                                                        | Clear site data.                                                                                    |
| `oa_automations_v2`                  | Automations service                | Automation definitions, schedules, and settings. API keys are not stored in this record.                                                                                     | Delete automations, or clear site data.                                                             |
| `oa_automation_runs_v2`              | Automations service                | Automation run history, including skipped and missed runs; bounded to the newest 25 runs per automation and 100 total, with outputs/errors shortened near 12,000 characters. | Archive or clear history in the Automations page, delete runs in an automation, or clear site data. |
| `oa_automation_email_logs_v2`        | Automations service                | The most recent 50 email delivery attempts.                                                                                                                                  | Clear site data.                                                                                    |
| `oa_encrypted_vault_v2`              | Automations service                | Versioned ciphertext records for automation keys (see the end). Key is in IndexedDB.                                                                                         | Remove the automation key, or clear site data.                                                      |
| `oa_automation_run_locks_v2`         | Automations service                | Active single-flight run locks (`{ runId, startedAt, heartbeatAt }`) preventing duplicate runs across tabs.                                                                  | Released when the run finishes or times out (2 minutes), or clear site data.                        |
| `oa_missed_runs_banner_dismissed_at` | Automations page                   | Timestamp for the last dismissed missed-run notice.                                                                                                                          | Clear site data.                                                                                    |
| `oa_scheduled_jobs`                  | Scheduler hook                     | Scheduled job definitions without their API keys.                                                                                                                            | Delete scheduled jobs, or clear site data.                                                          |
| `oa_scheduler_results`               | Scheduler hook                     | Recent scheduled-job results.                                                                                                                                                | Clear site data.                                                                                    |
| `oa_execution_traces`                | Execution trace helper             | Up to 20 workflow traces with bounded step input and output.                                                                                                                 | Clear traces in the app, or clear site data.                                                        |
| `oa_theme`                           | Theme helper                       | `light` or `dark`. The key is absent when the system theme is followed.                                                                                                      | Choose the system theme, or clear site data.                                                        |
| `sidebar-category-collapsed-state`   | Sidebar                            | Which catalogue categories are collapsed.                                                                                                                                    | Clear site data.                                                                                    |
| `open-agents-workflows`              | Workflows hook                     | Locally saved custom workflows used when Supabase is not configured.                                                                                                         | Clear site data.                                                                                    |
| `oa_search_history_v1`               | Catalogue and command palette      | Up to 10 remembered or submitted searches, including catalogue filters and view.                                                                                             | Remove one search or clear all in Recent searches, or clear site data.                              |
| `oa_run_notification_privacy`        | Notification preferences           | User preference for hiding or showing sensitive run details in browser notifications.                                                                                        | Clear site data.                                                                                    |

`oa_analytics_update`, `oa_activity_update`, `oa_automation_storage_error`, and `oa_search_history_update` are browser event names, and `open-agents-automation-scheduler` and `open-agents-automation-history` are cross-tab `BroadcastChannel` names, not stored keys.

## `sessionStorage` keys

Session storage disappears when the tab closes. API keys are also wrapped with an eight-hour expiry, so a long-lived tab does not keep a key indefinitely.

| Key pattern                                                                                               | What it contains                                                                                                              | Expiry and clearing                                                                  |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `OpenAgents_openai_key`, `OpenAgents_anthropic_key`, `OpenAgents_gemini_key`, `OpenAgents_openrouter_key` | JSON `{ key, expiresAt }` for the key settings page.                                                                          | Eight hours; cleared by the matching key action, Clear all keys, or closing the tab. |
| `oa_apikey_<provider>`                                                                                    | JSON `{ key, expiresAt }` used by the agent key bar and workflow runner.                                                      | Eight hours; cleared when the key is removed or the tab closes.                      |
| `oa_apikey_expiry_notice_<provider>`                                                                      | Non-secret `expiresAt` timestamp kept after an `oa_apikey_<provider>` entry expires so the UI can explain why it disappeared. | Cleared when a key is saved or removed for that provider, or when the tab closes.    |
| `oa_scheduler_key_<jobId>`                                                                                | Provider key for one scheduled job.                                                                                           | Cleared when the job or key is removed, or the tab closes.                           |

Older builds wrote plaintext provider keys to `localStorage`. The key helpers migrate a legacy value into session storage with a fresh expiry and delete the local copy. A short-lived legacy plaintext value may still be migrated the first time it is read.

## IndexedDB

The automation vault uses database `open-agents-secure-keystore`, version `1`, object store `crypto-keys`, record id `automation-vault-v2`. The record is a non-extractable AES-GCM `CryptoKey`; the encrypted values are the `oa_encrypted_vault_v2` entry in `localStorage`.

Deleting the IndexedDB record makes existing vault ciphertext unreadable. Clearing only `localStorage` leaves the device key behind but removes the ciphertext.

## Supabase and service worker storage

When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured, the Supabase client stores its own auth session under a `sb-<project-ref>-auth-token` key in `localStorage`. That key is managed by Supabase, not by the Open Agents storage helpers. Clearing site data signs the browser out.

The production build registers a service worker. Cache Storage entries belong to the worker and are replaced when a new version activates; they do not contain feature data beyond the cached app shell and assets.

## Clearing browser data

- **Clear a provider key** in Settings removes that session key, its scheduled-job copies, and the default-provider preference if it pointed at that provider.
- **Clear all keys** in Settings removes every provider key and the default-provider preference. It does not delete history, collections, prompts, automations, or listings.
- **Clear History**, **Clear analytics**, and the prompt-history clear action remove only the feature named in the control.
- **Clear saved data** on the app error screen clears `localStorage` and `sessionStorage`, then reloads. It does not delete the IndexedDB device key. Use the browser's site-data controls when you also want to remove the vault key.
- **Clear site data** in the browser removes local storage, session storage, IndexedDB, and Cache Storage for the origin. It cannot be undone.

Before sharing a diagnostic export or a marketplace listing, remove pasted secrets. Marketplace storage sanitizes credential-shaped fields, but that is a safety net, not a licence to publish keys.

## Automation vault record versions

`oa_encrypted_vault_v2` is a JSON object mapping an automation id to one record. Each record has its own version so a single record can be migrated or rejected without touching the others.

- Version 0 (older builds): the record is the bare ciphertext string. It is read as before and wrapped into a version 1 record, with the ciphertext carried over unchanged and without decrypting it.
- Version 1: `{ "version": 1, "ciphertext": "v2:<base64>", "updatedAt": <ms> }`. `updatedAt` is absent on records that were wrapped from version 0.
- A record that is unreadable (wrong shape, empty ciphertext, invalid version) is removed on its own and a `CredentialProtectionError` with code `VAULT_RECORD_CORRUPT` is logged once per page load. The log carries the code and the automation id, never key material. That automation then has no key and asks for re-entry.
- A record with a version newer than this build understands is left untouched and reported with code `VAULT_RECORD_UNSUPPORTED_VERSION` when it is read, so rolling back or running two builds does not lose it.
- If the whole entry is not a JSON object, it is treated as empty and `VAULT_CORRUPT` is logged; the next saved key replaces it.

## Obsolete entries and versioned cleanup

As Open Agents evolves, renamed or retired storage keys are swept automatically at startup by `cleanupObsoleteStorage()` in `src/lib/storageCleanup.js` when `oa_storage_schema_version` is absent or older than the current schema version:

- **Retired v1 automation and vault records**: `oa_automations_v1`, `oa_automation_runs_v1`, `oa_automation_email_logs_v1`, `oa_encrypted_vault_v1`, `oa_automation_run_locks_v1`, `oa_automations`, `oa_automation_runs`, and `oa_vault`.
- **Retired legacy preference keys**: `OpenAgents_api_keys`, `OpenAgents_theme`, `OpenAgents_favorites`, `OpenAgents_collections`, `OpenAgents_prompts`, and `OpenAgents_analytics`, as well as any unrecognized `oa_*` or `OpenAgents_*` entries not in the active registry.
- **Preserved data**: Every active key documented above, legacy plaintext provider keys awaiting first-read migration (`OpenAgents_<provider>_key`), and third-party keys (such as Supabase `sb-<project-ref>-auth-token`) are left untouched.
