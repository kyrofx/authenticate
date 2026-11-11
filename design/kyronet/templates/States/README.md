The four non-content states of a data region: empty, failed load, loading and toasts.

Use these in place of the content of a table, list or panel.

- You provide: the name of the missing thing, what failed, and the toast messages.
- Empty: `kn-empty` with one sentence ("No API keys.") and one action ("Create key"). Keep the table header so the columns stay visible.
- Failed load: `kn-error-state` with `role="alert"`, what failed in one or two sentences, and a "Retry" button.
- Loading: static `kn-skeleton` blocks sized like the cells they stand in for, in a region marked `aria-busy="true"`. No animation and no spinner.
- Toasts: a `kn-toast-stack` in the bottom right (bottom centre on phones). Each `kn-toast` has an icon, a message and a dismiss button. Success uses `role="status"` and dismisses after about 5 seconds; errors use `role="alert"` and stay until dismissed.
