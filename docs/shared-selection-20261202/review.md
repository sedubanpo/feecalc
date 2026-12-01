# Shared calendar and lesson choices — 2026-12-02

The calculator now uses the same date grid for the forecast range, first-registration start date, selected-mode cutoff, temporary single/repeating lessons, and progress occurrence editing. Lesson choices in forecast planning, fixed/selected mode, and temporary entry use a shared teal card showing course, teacher, duration, time, price and its unit. Existing prior-month and next-month candidates use matching teal selected surfaces.

Temporary entry updates the heading when its date changes. Progress occurrence editing commits date and terms together, rejects same-course overlaps, and remains reversible with one undo. Original intranet snapshots remain unchanged. First registration retains its existing four-week billing rule. Saved drafts retain dates and tuition semantics. Monthly query filters and time-of-day inputs keep their existing controls.

## Functional checks

- 80 passing unit/regression tests: progress-core, calendar-core, notice-records, progress-ui and workspace-ui.
- 7 passing browser scenarios in `tests/selection-ui.browser.cjs`: leap day/year rollover/keyboard, fixed and selected mode amounts and cutoff, prior-course cards and single-date entry, inclusive repeats, atomic edit/conflict/undo/restore, original snapshot preservation and stale-context rejection, explicit custom/next-month selection.
- 6 passing browser scenarios in `tests/planner-records.browser.cjs`: range and cards, text copy auto-save, reload deduplication, actual PNG download/clipboard, failure retry and stale save protection.
- Both browser suites used a local HTTP server and a synthetic gateway. No live tuition/student writes. Browser error lists are empty; scenario results are in `results.json`.
- `git diff --check` passed.

Run browser scenarios with `NODE_PATH=/tmp/fee-planner-qa/node_modules node tests/selection-ui.browser.cjs` and `node tests/planner-records.browser.cjs` with the same NODE_PATH. Chrome executable is configured in each script.

## Visual checks

Two bounded desktop/mobile batches: 1440×1000 and 390×844. Checked first-registration/cutoff calendar, course selection cards, temporary creation and edit dialogs. No horizontal overflow in the checked page/dialog views. Modal actions remain visible while scrolling expanded calendars; month limits, selection, focus and disabled states are distinct.

Impeccable detector reported only advisory values already used by the existing teal planner: 10/12px radii and muted teal border/hover colors. These intentionally preserve the user-requested production theme; the older DESIGN.md palette was not rewritten.

Included screenshots use only synthetic names and fees. Deployment is via the repository's GitHub Pages main branch; the live asset comparison is performed after the push.
