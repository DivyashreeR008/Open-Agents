// The collection name that was typed but not created when the collection picker
// last closed, so reopening it (for the same or another agent) does not lose it.
// Kept for the page session only: it is cleared by creating the collection or
// by clearing the field, and is never written to storage.
let unsavedName = ''

export function getCollectionPickerDraft() {
  return unsavedName
}

export function setCollectionPickerDraft(value) {
  unsavedName = typeof value === 'string' ? value : ''
}
