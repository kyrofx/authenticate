Aegis's own sign-in form: email, password and one "Sign in" button on a signed-out page.

Use it only in Aegis. Tools keep the SignIn template and hand off to this page.

- You provide: the application name for "to continue to {application}", an optional client logo, an optional captcha widget, and the error to show.
- Page skeleton: `<div class="kn-rings"></div>` then `<main class="kn-auth">` holding one `kn-auth-panel` and, when a client logo is shown, a `kn-auth-foot` reading "Secured by KyroNET".
- With no client logo, the logo above the heading is the `kn-logo` lockup, never the mark alone. The mark appears only in the "Secured by KyroNET" line.
- Fields use `kn-field-label`. Email has `autocomplete="username"`; password has `autocomplete="current-password"` and a `kn-input-action` button that shows or hides it.
- The captcha slot sits above the button. One primary button, full width: "Sign in". Under a rule, the text link "Cancel and go back".
- While the request is in flight the button is disabled and reads "Signing in".
- Errors appear in a `kn-alert kn-alert-danger` with `role="alert"` above the form. After an error the email stays filled and focus moves to the password.
- Error copy, used exactly: "Email or password is incorrect. Check both and try again." / "Account locked. Try again in 15 minutes." / "Verify your email address before signing in. Check your inbox for the link." / "Your account does not have access to {application}. Ask an accounts administrator."
- The first message is used for an unknown email and for a wrong password alike. Never reveal whether an account exists.
- The preview uses classes only, so the panel markup can be copied into a page under a strict content security policy.
