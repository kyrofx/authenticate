The second sign-in step: a 6-digit authenticator code, or a recovery code.

Use it after Credentials when the account has two-step verification turned on.

- You provide: the application name and the error to show.
- The logo above the heading is the `kn-logo` lockup, never the mark alone.
- Heading "Two-step verification", then "Enter the 6-digit code from your authenticator app to continue to {application}."
- One `kn-code-input` with `autocomplete="one-time-code"` and `inputmode="numeric"`. Primary button: "Verify code".
- The text button "Use a recovery code instead" swaps the field for a free-text `kn-input kn-input-mono` labelled "Recovery code"; the button then reads "Use an authenticator code instead".
- Error copy: "That code is not valid. Enter the current code from your app." / "Too many invalid codes. Sign in again." / "Account locked. Try again in 15 minutes."
- After an error the field is cleared and focused.
