// localStorage keys the automation pages show. Kept apart from automationsService so pages can
// watch for changes to them without depending on the service module.
export const AUTOMATIONS_STORAGE_KEY = 'oa_automations_v2'
export const AUTOMATION_RUNS_STORAGE_KEY = 'oa_automation_runs_v2'
export const AUTOMATION_EMAIL_LOGS_STORAGE_KEY = 'oa_automation_email_logs_v2'

/** A change to any of these in another tab means the pages should reload. */
export const AUTOMATION_STORAGE_KEYS = [
  AUTOMATIONS_STORAGE_KEY,
  AUTOMATION_RUNS_STORAGE_KEY,
  AUTOMATION_EMAIL_LOGS_STORAGE_KEY,
]
