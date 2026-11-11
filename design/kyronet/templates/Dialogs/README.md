Confirm dialogs and the shown-once secret dialog.

Use a confirm dialog before any destructive action, and the secret dialog when a value will never be shown again.

- You provide: the action, the object, the consequence, and for a secret the value.
- Structure: a `kn-scrim` holding a `kn-dialog` with `kn-dialog-head`, `kn-dialog-body` and `kn-dialog-foot`. On phones the dialog becomes a bottom sheet.
- Confirm: the title names the action and the object ("Delete API key 'Directory sync'"). The body states the consequence in one sentence. The buttons are "Cancel" and the verb with its object.
- If the action can be undone, the confirm button is `kn-btn-danger`. Use `kn-btn-danger-solid` only when it cannot be undone, once per dialog, and say "This cannot be undone." in the body.
- Shown-once secret: a `kn-secret` with the value in a `kn-copy`, a copy button, and the line "This value is shown once." The dialog has one button, "I have saved it", and does not close on a scrim click or Escape.
- Behaviour is in the brand book under Behaviour: focus trap, Escape, focus return, no scroll behind.
