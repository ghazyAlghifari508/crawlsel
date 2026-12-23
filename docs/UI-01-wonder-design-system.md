# UI-01 - Wonder Design System Migration

## Final status

Complete. Manual visual acceptance remains with the user; no automated browser QA was performed.

## Findings from DESIGN.md and DESIGN.html

- `DESIGN.md` is a measurement-only style reference of `wonder.design` captured at 1440x900. It reports 250 sampled elements, the type hierarchy (42 / 34 / 26 / 18 / 16 / 14 / 10px), the three font families, sampled spacing, radius and elevation values, and explicitly marks the theme as unknown.
- `DESIGN.html` is the complete saved page. Its root element is `<html class="dark">`, so the capture is the dark theme. Its stylesheet defines the real role tokens: `--background #0d0d0d`, `--background-elevated #141414`, `--foreground #ffffff`, `--foreground-secondary` at 70%, `--foreground-tertiary` at 40%, `--accent #bc49e9`, `--surface #202020`, `--border #3e3e3e`, `--border-subtle` at 7%, and a 10px base radius with 8px controls.
- Wonder is not "a dark background with purple accents": it is a warm-neutral editorial system with a restrained accent, hairline separators, mixed 8px and fully-rounded controls, and a strong type hierarchy.

## Verified Wonder properties

- Fonts: Inter/interDigits, Uncut Sans Variable, JetBrains Mono.
- Type steps and tracking: 42/43.68/-1.05, 34/37.4/-0.85, 26/29.9/-0.26, 18/25.2, 16/24, 14/21, mono 10/15/0.5.
- Colors: canvas, elevated background, foreground tiers, accent, surface, border, subtle border.
- Shapes: 8px buttons and inputs, 10px surfaces, fully-rounded tags/pills where measured.
- Layout evidence: 1280px maximum container and 40px horizontal padding at desktop.

## Unverified properties and implementation decisions

- The capture did not prove color roles or interaction states. Success, warning and danger colors are Crawlsel implementation decisions, documented in `tokens.css`.
- The reference ships both light and dark themes. Crawlsel has no theme switch, and the captured reference is dark, so one dark theme is implemented. The light values were not adopted to avoid a second, unverified visual system.
- `interDigits` is Wonder's Inter with the `salt` feature. Crawlsel loads Inter Variable and enables `salt` on body text.
- No proprietary Wonder artwork, logo or brand copy is reused. The Crawlsel mark is original.

## Old vs new foundation

| Area | Before | After |
| --- | --- | --- |
| Body type | Geist | Inter Variable |
| Heading type | Geist with Fraunces italic emphasis | Uncut Sans |
| Code type | System monospace | JetBrains Mono |
| Palette | Lime, cream, mint, black ink | Neutral dark canvas, white foreground tiers, purple accent |
| Borders | Thick black outlines | Hairlines and 1px neutral borders |
| Elevation | Hard 2px offset shadows | 1px inset lines and rare soft popover shadows |
| Radii | Mixed 4px and pills | 8px controls, 10px surfaces, functional pills |

## Updated shared components

Header and navigation, account menu, buttons, URL composer, inputs and selects, toggles, mode tabs, notices, dialogs, progress, tables, empty states, history rows, status tags, pagination and the account/auth/workspace surfaces.

## Removed legacy styles

The topographic hero background and its component, the lime/cream/mint palette tokens, Fraunces emphasis, hard offset shadows, and the Geist/Fraunces font dependencies. The token contract test was rewritten for the Wonder foundation.

## Font and asset availability

All three families are available from Fontsource: `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono` and `@fontsource/uncut-sans` (OFL-1.1). They are self-hosted; no proprietary asset was copied.

## Verification

- `tsc --noEmit`: pass.
- `biome check src`: pass.
- `vite build`: pass.
- `knip`: pass.
- Dead token/class inspection: no unused Wonder tokens and no dead shared classes.
- Vitest: full suite was run; 543 of 544 tests passed. The single failure was the pre-existing environment-bound `images/handler.recovery.integration.test.ts` hook timeout, unrelated to styling (it fails standalone as well).

## Remaining visual issues

Visual hierarchy, contrast and spacing still require the user's manual evaluation. No browser or screenshot QA was performed.

## Readiness for UI-02

Ready: the Wonder foundation, fonts and shared primitives are in place.

## Commit

`03b8df5 refactor(ui): migrate Crawlsel to Wonder design system`. Unrelated working-tree changes (DESIGN.md, prompt files, DESIGN.html) were preserved and not committed.
