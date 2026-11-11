Invite-only account creation in three steps: invite code, details, confirmation.

Use it in Aegis for people who were given an invite.

- You provide: the invite's title and description, and whether the invite is tied to an email address.
- The logo above the heading is the `kn-logo` lockup, never the mark alone.
- Step 1: one field, "Invite code", and the primary button "Continue".
- Step 2: the invite's title and description, then Email, Username, Display name and Password, and the primary button "Create account". The password has `autocomplete="new-password"` and the policy stated under it in `kn-help`: "8 or more characters with an upper-case letter, a lower-case letter and a digit."
- Success: "Account created" with "Check your inbox to verify your email address." When the invite is tied to an address, add "You cannot sign in until you do."
- Field errors go in a `kn-alert kn-alert-danger` above the form and name the field.
