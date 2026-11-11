A settings screen: tabs, then sections with a title and description on the left and controls on the right.

Use it for configuration that is saved as a whole.

- You provide: the sections, their fields and the current values.
- Each field is a `kn-field`: a `kn-label`, the control, and optional `kn-help`. Set machine values (URLs, IDs) with `kn-input-mono`.
- On/off options are rows with a `kn-toggle` on the right and a one-sentence consequence under the name.
- Destructive actions live in the last section, use `kn-btn-danger`, and state their effect in the label ("Sign out 23 sessions").
- "Save changes" is the one `kn-btn-primary`, bottom right, next to "Discard". It stays disabled until the current values have loaded, so a failed load cannot overwrite settings with blanks. While saving it is disabled and reads "Saving".
- On save, show a success `kn-toast` reading "Settings saved." Show a `kn-badge-accent` reading "Unsaved changes" while the form is dirty.
