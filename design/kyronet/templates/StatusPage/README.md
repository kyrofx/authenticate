A signed-out page that reports one outcome: signed out, device connected, or request failed.

Use it wherever a flow ends and there is nothing left to do on the page.

- You provide: the outcome, and for a failure the reason and the error code.
- Uses `kn-auth kn-auth-wide` with a `kn-auth-panel kn-auth-center`. Everything is centred: the `kn-logo` lockup (never the mark alone), a 48px `kn-icon-tile`, one `kn-h2` that fits on one line, one sentence, and for errors the error code in a `kn-chip`.
- The success tile is `kn-icon-tile-success`; the failure tile is `kn-icon-tile-danger`.
- Copy: "Signed out" with "You can close this window." / "Device connected" with "You can return to it." / "This request could not be completed." with the reason and "Go back to the application and try again."
- No buttons. The person closes the window or returns to the application.
