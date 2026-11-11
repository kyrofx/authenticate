Connecting a device that cannot show a sign-in form: enter its code, then confirm it.

Use it for the device authorization flow.

- You provide: the application name and the code to confirm.
- The logo above the heading is the `kn-logo` lockup, never the mark alone.
- Enter: heading "Connect a device", line "Enter the code shown on the device you want to sign in.", one `kn-code-input`, primary button "Continue".
- Confirm: heading "Confirm this device", line "{application} is asking to sign in on a device. Continue only if the code below matches the one on its screen.", the code in a `kn-well`, buttons "Cancel" and "Connect device", then the note "If you did not start this, or the codes do not match, cancel and close this window."
- "Connect device" is the only primary button. After it, show the StatusPage "Device connected" state.
