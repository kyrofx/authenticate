KyroNET is the shared interface language for internal tools and SaaS products. It is dark first, monochrome, compact and only slightly rounded. Type and thin rules do the structural work. Orange appears rarely and always means "act here" or "you are here".

## Principles

- **Monochrome first.** Build every screen in `bg`, `text`, `text-muted` and `border` before adding anything else. If a screen needs color to be understood, fix its hierarchy.
- **One orange per view.** `accent` fills the single primary action. Two orange buttons on one screen is a bug. The focus ring and the active nav or tab marker do not count toward the limit. Badges are neutral `kn-badge`; use `kn-badge-accent` only to flag something the person must act on.
- **Rules, not boxes.** Divide content with `border` hairlines and whitespace. Do not use shadows, gradients or blurred glass. There are no shadow tokens on purpose.
- **Slightly rounded.** Controls take `radius-md` (4px) and containers take `radius-lg` (6px). Nothing is rounder than that except dots, avatars and toggles.
- **Dense, then generous.** Controls and rows are compact (`control-md`, `row`). Space between regions is large (`space-8` and up).
- **Factual copy.** Every word on screen names a thing, states a fact or labels an action.

## Content

- Write the name as "KyroNET" in prose, headings, titles and anywhere it starts a sentence. Write it as "kyroNET" in lowercase mono contexts: breadcrumbs, footers, paths, CLI output and version strings. Never write "Kyronet". All capitals appear only inside the logo lockup, so do not set the name in the uppercase `label` style.
- Write in sentence case everywhere: "Create project", "No deployments yet". The only uppercase text is the `label` style.
- Address the reader as "you". Name the product or tool, never "we".
- Label buttons with a verb and an object: "Rotate key", "Export CSV", "Delete 3 rows". Avoid "OK", "Submit" and "Yes".
- State errors as what happened and what to do next: "Upload failed. The file is over 20 MB."
- Show numbers with units and consistent precision: "12.40 V", "99.98%", "4 min ago". Set them in the `data` style.
- Do not write taglines, eyebrow text, slogans or mood copy. A heading is the name of the thing below it.
- No emoji. No exclamation marks.
- Empty states say what belongs there and offer one action: "No API keys. Create key".

## Color

Themes are `dark` (default) and `light`. Set the theme with `data-theme` on the root element. Every token has a value in both.

**Surfaces.** `bg` is the page. `bg-raised` is for sidebars, table headers, panels and dialogs, always with a `border` edge. `bg-inset` is for wells: inputs and code blocks. `bg-hover` and `bg-selected` are interaction fills for rows, menu items and quiet buttons.

**Text.** `text` for headings and body. `text-muted` for secondary copy and mono labels. `text-subtle` for placeholders, timestamps and disabled labels, and never on `bg-selected`.

**Borders.** `border` draws dividing hairlines. `border-strong` draws the edge of anything interactive (inputs, checkboxes, outlined buttons), because that edge has to hold 3:1 against the surface.

**Accent.** `accent` is the logo orange, `#ff4500`, the same in both themes.

- Fill the primary button with `accent` and set its label in `on-accent`. The label is near-black in both themes; white on this orange fails contrast.
- Hover an accent fill with `accent-hover`.
- For orange text (links in running copy, the active nav label) use `accent-text`, which is darker in the light theme. Never set body-size text in `accent` on a light surface.
- `accent-subtle` is the tinted ground for an `accent-text` badge or callout.
- The secondary button is the solid neutral: `text` fill with a `bg` label. The tertiary button is outlined: `border-strong` edge, `text` label, `bg-hover` on hover.

**Status.** `success`, `warning`, `danger` and `info` are text and dot colors on `bg`, `bg-raised` and `bg-hover`. A status color always sits beside a word ("Healthy", "Degraded", "Failed"). A `kn-status` may show a 16px icon in place of the dot (`kn-status-icon`); color still never appears without a word. Do not fill large areas with status colors. `danger` is rose and `success` is teal so that neither is confused with the orange or with each other.

**Focus.** Every focusable element shows a solid `stroke-strong` outline in `focus` with a 2px offset. Never remove it.

## Type

Two families ship as font files: Geist (`sans`) and Geist Mono (`mono`). Both are variable, weights 100 to 900, Latin subset.

- Headings use `display`, `h1`, `h2`, `h3` at weight 600 with tight tracking. Use `display` once per page at most. Use one `h1` per screen.
- Interface text is `body` (14px). Use `body-strong` for button labels and emphasis, `small` for help text and dense cells, `lead` for intros and customer-facing copy.
- Pair large sans headings with small mono labels. Table headers, section markers, badges and the field labels of internal settings forms use `label`: 11px mono, uppercase, wide tracking, in `text-muted`.
- Form fields on sign-in, consent and any customer-facing form use `field-label` instead: sans, 13px/18px, weight 500, sentence case, in `text`. Non-technical people read these, so they are not set in uppercase mono.
- Numbers, IDs, timestamps and units use `data`. Code and terminal output use `code` on `bg-inset`.
- Use weights 400, 500 and 600 only. No italics for emphasis; use `body-strong`.
- Keep paragraphs within `measure` (640px).
- Links in running copy are underlined and stay underlined. Show the destination in the link text.

## Spacing and layout

The scale is a 4px grid: `space-1` through `space-24`. Do not use values off the scale.

- Inside controls: `space-3` horizontal padding, `space-1` between icon and label.
- Inside panels: `space-4` padding. Between panels: `space-6`. Between page sections: `space-8`. Above a page title: `space-12`.
- Controls are `control-md` (32px) tall. Use `control-sm` (24px) inside table rows and toolbars, and `control-lg` (40px) for the main action on customer-facing pages and for touch.
- Sign-in, consent, device and other signed-out pages use `control-lg` for every input and button. Inside `kn-auth` the stylesheet applies this for you.
- Table rows and menu items are `row` (36px) tall with a `border` hairline between rows. No zebra striping.
- App shell: a `sidebar` (240px) on `bg-raised` with a `border` right edge, and content up to `content` (1200px) with a `space-6` gutter (`space-4` on phones).
- Lay pages out on a simple column grid. Left-align everything. Center only empty states and dialogs.
- Put an h1 at the top of each page with a `stroke-strong` rule in `text` beneath it, then the content.

## Shape, borders and elevation

- Corners: `radius-md` for buttons, inputs, selects and menus. `radius-lg` for panels, stat groups, dialogs and images. `radius-sm` for checkboxes, badges, inline code and chart bars. `radius-full` only for status dots, avatars and toggles. `radius-none` for full-bleed structure: the sidebar, top bars and table rows.
- Every line is `stroke` (1px). `stroke-strong` (2px) is reserved for the focus ring, the active-tab rule and the rule under an h1.
- No shadows. Floating layers (dialogs, menus and toasts) separate from the page with a `border-strong` edge on `bg-raised`. A dialog also sits over a scrim of `bg` at 70% opacity.

## Motion and states

Motion is short and physical. It confirms an input and then stops.

- Hover: change the fill to `bg-hover` (or `accent-hover`) in 80ms.
- Press: change the fill to `bg-selected` and move the control down 1px, in 80ms. Release returns in 120ms.
- Menus, dialogs and popovers: fade in and rise 4px over 120ms with `cubic-bezier(0.2, 0, 0, 1)`. Close in 80ms.
- Nothing moves for longer than 200ms. No bounces, parallax, spinners or looping decoration.
- Under `prefers-reduced-motion` nothing moves. Keep the color change.
- Disabled controls use `text-subtle` for the label and `border` for the edge, with no hover state.

## Patterns

**Loading.** Show static skeletons: `kn-skeleton` blocks in `bg-hover` with `radius-sm`, sized like the content they stand in for, with no animation. Mark the region `aria-busy="true"`. A button that is working is disabled and its label changes to the present participle ("Signing in", "Saving"). No spinners.

**Destructive actions.** `kn-btn-danger` (rose text on the outlined button) is the default for anything destructive. `kn-btn-danger-solid` (`danger` fill, `on-danger` label) is allowed only as the confirm button inside a confirm dialog for an action that cannot be undone, one per dialog. A confirm dialog's title names the action and the object ("Delete API key 'Directory sync'"), its body states the consequence in one sentence, and its buttons are "Cancel" and the verb with its object.

**Alerts.** `kn-alert` is an inline message above a form or in a panel: an icon, then one or two sentences in `text`, on `bg-raised` with a `border` hairline. Only the icon takes the status color. Inside a panel, auth panel or dialog, which are already `bg-raised`, the alert drops to `bg` so it stays visible.

**Charts.** Monochrome bars or lines in `text-muted`, with `accent` for the current period only. When two series must be told apart (successful versus failed sign-ins), the first is `text-muted` solid and the second is `danger` dashed, and the legend names each with a word.

**Empty and failed states.** `kn-empty` is one sentence and one action, centred. `kn-error-state` says what failed and offers "Retry". A form must not enable its save button until the current values have loaded, so a failed load cannot overwrite settings with blanks.

**Signed-out pages.** Sign-in, two-step, consent, device and status pages use `kn-auth`: a 400px column, centred, with the content in a `kn-auth-panel` (`bg-raised`, `border` hairline, `radius-lg`, `space-8` padding). `kn-auth-wide` is 560px, for status pages.

- These pages may show `kn-rings` behind the panel: concentric `border` hairlines that fade out. This is the only decoration in the system. Do not use it on signed-in screens.
- An application may supply its own logo and a background image for its sign-in page. The logo sits above the heading at 32px tall (`kn-auth-logo`) and is never recolored. With no client logo, that position holds the KyroNET lockup (`kn-logo`), never the mark alone. A background image is an `<img class="kn-auth-bg">` covered by `kn-auth-bg-scrim`, which is `bg` at 70% with no blur. When a client logo is shown, the KyroNET mark moves to a "Secured by KyroNET" line under the panel (`kn-auth-foot`).
- Sign-in error copy never discloses whether an account exists.

**Theme.** Keep `data-theme` on the root element. Store the choice in one cookie shared by every tool and by Aegis, so the sign-in page opens in the theme the person was just using: `kn_theme`, value `dark` or `light`, set on the parent domain the tools and Aegis share (`Path=/; Max-Age=31536000; SameSite=Lax`, not `HttpOnly`). Browser storage is per origin, so it cannot be shared between a tool and Aegis. Servers read the cookie and write `data-theme` into the HTML, so the page needs no script and does not flash. No cookie means `dark`.

## Behaviour

`ui/kyronet.css` has no script. Whoever implements a component provides this behaviour.

- Dialogs: `role="dialog"` and `aria-modal="true"`, labelled by the title. Focus moves into the dialog and is trapped there. Escape closes the top-most dialog only. Focus returns to the trigger. The page behind does not scroll. The shown-once secret dialog does not close on a scrim click or Escape.
- Menus: arrow keys move between items, Enter activates, Escape closes and returns focus to the trigger.
- Toasts: success toasts use `role="status"` and are announced politely; error toasts use `role="alert"` and are announced assertively. Success toasts dismiss after about 5 seconds. Errors stay until dismissed.
- Drawer: below 1024px the menu button toggles `is-open` on the `kn-drawer` and sets `aria-expanded`. Escape and a scrim click close it.
- Sign-in: after an error the email stays filled and focus moves to the password field.
- Icon-only buttons have an accessible name (`aria-label`).
- Under `prefers-reduced-motion` nothing moves.

## Interface classes and page templates

`ui/kyronet.css` is one plain stylesheet of `kn-` classes built only on the tokens. Load it after the tokens stylesheet. It needs no framework and no script, so server-rendered pages can link it directly. It works under a strict content security policy: every template in the Auth group uses classes only, with no inline `style` attributes, no event handler attributes and no script.

- Type: `kn-display`, `kn-h1`, `kn-h2`, `kn-h3`, `kn-lead`, `kn-small`, `kn-label`, `kn-field-label`, `kn-data`, `kn-code`, `kn-muted`, `kn-subtle`, `kn-link`.
- Actions: `kn-btn` (outlined), with `kn-btn-primary`, `kn-btn-solid`, `kn-btn-quiet`, `kn-btn-danger`, `kn-btn-danger-solid`, `kn-btn-icon`, `kn-btn-block`, `kn-btn-link`, sizes `kn-btn-sm` and `kn-btn-lg`, and `kn-btn-row` for a pair of equal buttons.
- Forms: `kn-field`, `kn-input`, `kn-input-mono`, `kn-input-wrap` with `kn-input-action` (trailing icon button), `kn-code-input` (one-time code), `kn-select`, `kn-textarea`, `kn-help`, `kn-check`, `kn-toggle`.
- Feedback: `kn-alert` with `-danger`, `-success`, `-warning`, `-info`; `kn-toast-stack`, `kn-toast` with `-success`, `-danger`, `kn-toast-msg`, `kn-toast-close`; `kn-empty`; `kn-error-state`; `kn-skeleton` with `-25`, `-50`, `-75`, `-value`, `-block`.
- Data: `kn-table`, `kn-table-wrap`, `kn-pagination`, `kn-list`, `kn-status` with `-success`, `-warning`, `-danger`, `-info`, `-off`, `-icon`; `kn-badge`, `kn-chip`, `kn-kbd`, `kn-stats`, `kn-avatar` (24px) and `kn-avatar-lg` (32px), `kn-copy` with `kn-copy-value`, `kn-secret`, `kn-well`; `kn-chart`, `kn-chart-line`, `kn-chart-line-2`, `kn-chart-grid`, `kn-legend`, `kn-legend-key`, `kn-legend-key-2`.
- Overlays: `kn-scrim`, `kn-dialog`, `kn-dialog-head`, `kn-dialog-body`, `kn-dialog-foot` (the body scrolls, the foot stays pinned, and the dialog is a bottom sheet on phones); `kn-menu-anchor`, `kn-menu`, `kn-menu-item`, `kn-menu-item-danger`, `kn-menu-rule`.
- Icons and logo: `kn-icon` (16px), `kn-icon-lg` (24px), `kn-icon-tile` with `-success`, `-danger` (48px), `kn-mark` (the mark, in a line with text only), `kn-logo` with `kn-logo-mark` and `kn-logo-name` (the lockup, wherever the logo stands alone).
- Structure: `kn-shell`, `kn-sidebar`, `kn-drawer`, `kn-drawer-scrim`, `kn-menu-btn`, `kn-brand`, `kn-nav`, `kn-topbar`, `kn-main`, `kn-pagehead`, `kn-tabs`, `kn-panel`, `kn-toolbar`, `kn-rule`, `kn-rule-strong`.
- Signed-out pages: `kn-auth`, `kn-auth-wide`, `kn-auth-panel`, `kn-auth-head`, `kn-auth-logo`, `kn-auth-form`, `kn-auth-center`, `kn-auth-foot`, `kn-auth-bg`, `kn-auth-bg-scrim`, `kn-rings`.

Start a new screen from the closest template and keep its structure. Both themes are required on every screen.

| Template | Group | Start from it for |
| --- | --- | --- |
| SignIn | Pages | The signed-out front page of an internal tool. One button: "Continue with Aegis". |
| Dashboard | Pages | The first screen after sign-in: stats, charts, service status, a loading panel, recent rows. |
| Records | Pages | Any searchable, filterable list with row menus, pagination and bulk actions. |
| TextTool | Pages | Formatters, diff viewers, encoders and other two-pane text utilities. |
| Settings | Pages | Sectioned configuration forms with toggles and destructive actions. |
| Credentials | Auth | Aegis's own email and password form. Tools keep using SignIn. |
| TwoStep | Auth | The authenticator or recovery code step. |
| Consent | Auth | An application asking for access to the account. |
| DeviceCode | Auth | Entering and confirming a device code. |
| StatusPage | Auth | Signed out, device connected, request failed. |
| Register | Auth | Invite-only account creation. |
| Dialogs | Patterns | Confirm dialogs and the shown-once secret. |
| States | Patterns | Empty, failed load, skeleton and toasts. |

Each template's preview inlines a copy of `ui/kyronet.css`. Edit the stylesheet first, then copy the change into the previews. Classes that start with `pv-` are preview scaffolding that lays several states side by side; they are not part of the stylesheet and are not copied.

## Logos

Logo files are in the Logos asset group. Use them as files; never redraw the mark.

- Never show the mark (`kyronet_icon`) by itself. Wherever the logo stands alone, with no text beside it on the same line, use the `kyronet_primary` lockup: above the heading on two-step, device, status and other signed-out pages, on splash and error screens, in emails and documents.
- The mark alone is allowed only in a line with text: beside the tool name in a header (`kn-brand`, as in TextTool and the app sidebar) and in the "Secured by KyroNET" line.
- In an interface, inline the lockup as `<svg class="kn-logo" viewBox="0 0 300 80">` using the two paths from `kyronet_primary_outlined.svg`, with the classes `kn-logo-mark` and `kn-logo-name`. It is 32px tall. The mark is filled with `accent` and the name with `text`, so the dark theme matches `kyronet_primary` exactly and the name stays legible in the light theme.

- The mark is a single slanted orange bar (`kyronet_icon`). It works on any `bg-*` surface in either theme.
- `kyronet_primary` (orange mark, white name) is for dark surfaces. `kyronet_black` is for light surfaces and single-color print. `kyronet_wire` is decorative, on dark surfaces, at 160px wide or more.
- Keep clear space of one mark-width on all sides. Minimum height: 16px for the icon, 24px for a lockup.
- Do not recolor, stretch, rotate or add effects, and do not place the mark on an `accent` fill.
- The name in the lockup is Orbitron 900. Orbitron is the logo face only; never use it in the interface.
- In product headers, show the mark at 16px beside the tool name in live text (the `kn-brand` class). The templates inline the path from `kyronet_icon.svg` unchanged as `kn-mark`, filled with `accent`.
- `kyronet_primary_outlined` and `kyronet_black_outlined` are the lockups with the name converted to outlines in Orbitron 900, so they render correctly anywhere. Prefer them to the live-text originals.

## Iconography

The icon set is lucide (ISC licence). The Icons asset group holds the icons in use, and `ui/icons.svg` holds the same icons as a sprite.

- Prefer a text label over an icon. Icons are for nav items, status, and icon-only row actions.
- Draw every icon in the `icon` box (16px) with the `kn-icon` class: no fill, stroke width 1.5 on lucide's 24-unit grid, round caps and joins, in the color of the adjacent text. `kn-icon-lg` is 24px, used only inside a `kn-icon-tile` or a `kn-error-state`.
- Use an icon inline so it takes the text color: either paste the paths from the asset file into `<svg class="kn-icon" viewBox="0 0 24 24" aria-hidden="true">`, or reference the sprite with `<svg class="kn-icon" aria-hidden="true"><use href="icons.svg#i-check"/></svg>`. The files in the Icons group have a fixed gray ink for browsing and `<img>` use.
- An icon-only button needs an accessible name and a tooltip. Icons beside a label are `aria-hidden`.
- Add a new icon from lucide only, at the same settings. Do not use emoji, filled or multi-color icons, or icons from a second set.
