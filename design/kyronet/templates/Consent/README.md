An application asks the signed-in person for access to their account.

Use it when a client requests scopes the person has not yet granted.

- You provide: the application's logo and name, and the list of requested scopes with a plain-language name for each.
- The client logo sits above the heading at 32px tall and is never recolored. The KyroNET mark moves to the "Secured by KyroNET" line under the panel.
- Line under the name: "{application} is asking for access to your account."
- Each `kn-list` row has the plain-language name on the left ("Your email address") and the raw scope on the right in `kn-data` (`email`).
- Buttons in a `kn-btn-row`: "Deny access" (outlined) then "Allow access" (primary).
