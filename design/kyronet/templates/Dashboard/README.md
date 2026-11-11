An overview screen inside the app shell: stat row, charts, a service list, a loading panel and a recent-items table.

Use it as the first screen after sign-in.

- You provide: nav items, four stats at most, one time series, and the latest rows of the main record type.
- Shell: `kn-shell` with `kn-sidebar` and `kn-nav`. The sidebar foot shows the signed-in name only. The active nav item is the only one with `is-active`.
- Page head: `kn-pagehead` with one `kn-h1` and a toolbar. Only one button in the view is `kn-btn-primary`.
- Stats use `kn-stats`: a `kn-label`, a `kn-stat-value` and one line of `kn-data` context each.
- Charts are monochrome bars or lines in `text-muted`. `accent` marks only the current period.
- A two-series chart draws the first series with `kn-chart-line` (solid) and the second with `kn-chart-line-2` (`danger`, dashed), and names both in a `kn-legend`.
- While a panel loads, show `kn-skeleton` rows shaped like its content and mark the panel `aria-busy="true"`.
- Below 1024px the sidebar is a `kn-drawer` opened by the `kn-menu-btn` in the top bar.
- Every status is a `kn-status` dot with a word.
