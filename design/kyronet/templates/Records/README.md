A list screen for one record type: tabs, filters, bulk actions, a dense table with row menus, and pagination.

Use it for any collection a person searches, filters and acts on.

- You provide: columns, rows, filter options and the bulk actions that apply.
- Tabs (`kn-tabs`) split the list by state. Filters sit in one `kn-toolbar` above the table with the result count on the right.
- Set IDs, dates, counts and sizes in `kn-data`. Right-align numeric columns with `num`.
- Selected rows take `is-selected`. The bulk bar appears only while rows are selected and names the count in each destructive label ("Delete 2 rows").
- Per-row actions live in a `kn-menu` opened from an icon-only button with an accessible name ("Actions for sub_8f3a21"). Destructive items are last, under a `kn-menu-rule`.
- `kn-pagination` shows the range ("1–9 of 2,318") with "Previous" and "Next".
- A bulk delete opens a confirm dialog first. It cannot be undone, so its confirm button is `kn-btn-danger-solid`.
- The preview shows two frames: the list with a row menu open, then the bulk delete dialog.
- Row actions outside the menu are `kn-btn-sm kn-btn-quiet`. This screen has no primary button unless creating a record is the main task.
