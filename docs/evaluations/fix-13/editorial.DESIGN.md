# Fixture editorial - Style Reference

## Visual Identity

Build the visual foundation around the #f4e9d9 canvas. Preserve the relationship between 42px headings and 17px body text.

## Color System

| Semantic token | Color | Use | Palette reference |
| --- | --- | --- | --- |
| --color-canvas | #f4e9d9 | Canvas | --color-palette-canvas |
| --color-text | #24242a | Text | --color-palette-text |

| Content | Foreground | Surface layers (nearest first) |
| --- | --- | --- |
| H1 | --color-palette-text | --color-palette-canvas |
| Body | --color-palette-text | --color-palette-canvas |
| Caption | --color-palette-text | --color-palette-canvas |

## Typography

| Style | Use | Typeface stack | Size / line height | Weight / style | Tracking / transform | Font settings |
| --- | --- | --- | --- | --- | --- | --- |
| Display | H1 | Georgia, serif | 42px / 46px | 700 / normal | normal / none | normal / normal |
| Body | Body | Georgia, serif | 17px / 26px | 400 / normal | normal / none | normal / normal |
| Caption | Caption | Arial, sans-serif | 13px / 18px | 400 / italic | normal / none | normal / normal |

Apply each type style as a complete combination to preserve the relationship between hierarchy and reading rhythm.

## Spacing & Density

| Property | Value | Use |
| --- | --- | --- |
| max-width | 576px | Body |
| margin | 28.14px 0px | H1 |
| margin | 17px 0px | Body |
| margin | 8px | Canvas |

## Surfaces & Elevation

| Surface purpose | Color |
| --- | --- |
| Canvas | #f4e9d9 |

## Layout System

| Region | Arrangement and constraints | Content |
| --- | --- | --- |
| Body | display: block; max-width: 576px; margin: 17px 0px; text-align: start |  |

Preserve grouping, alignment and content relationships as the available width changes. Adapt containers to the application's content.

## AI Agent Implementation Guide

- Start with the target application's functional requirements and accessibility needs.

- For adaptation, reuse the semantic colors and complete type styles. Choose the documented roles that match the target content and preserve their hierarchy.

- Use the layout constraints to structure unfamiliar pages; let content and available space determine the final arrangement.

## Implementation Tokens

### CSS custom properties

```css
:root {
  --color-palette-canvas: #f4e9d9;
  --color-palette-text: #24242a;
  --color-canvas: var(--color-palette-canvas);
  --color-text: var(--color-palette-text);
  --font-display: Georgia, serif;
  --text-display: 42px;
  --font-weight-display: 700;
  --leading-display: 46px;
  --tracking-display: normal;
  --type-display-font-style: normal;
  --type-display-text-transform: none;
  --type-display-font-feature-settings: normal;
  --type-display-font-variation-settings: normal;
  --font-body: Georgia, serif;
  --text-body: 17px;
  --font-weight-body: 400;
  --leading-body: 26px;
  --tracking-body: normal;
  --type-body-font-style: normal;
  --type-body-text-transform: none;
  --type-body-font-feature-settings: normal;
  --type-body-font-variation-settings: normal;
  --font-caption: Arial, sans-serif;
  --text-caption: 13px;
  --font-weight-caption: 400;
  --leading-caption: 18px;
  --tracking-caption: normal;
  --type-caption-font-style: italic;
  --type-caption-text-transform: none;
  --type-caption-font-feature-settings: normal;
  --type-caption-font-variation-settings: normal;
  --spacing-canvas-margin: 8px;
  --container-body: 576px;
}
```

### Tailwind CSS v4

```css
@theme static {
  --color-palette-canvas: #f4e9d9;
  --color-palette-text: #24242a;
  --color-canvas: var(--color-palette-canvas);
  --color-text: var(--color-palette-text);
  --font-display: Georgia, serif;
  --text-display: 42px;
  --font-weight-display: 700;
  --leading-display: 46px;
  --tracking-display: normal;
  --font-body: Georgia, serif;
  --text-body: 17px;
  --font-weight-body: 400;
  --leading-body: 26px;
  --tracking-body: normal;
  --font-caption: Arial, sans-serif;
  --text-caption: 13px;
  --font-weight-caption: 400;
  --leading-caption: 18px;
  --tracking-caption: normal;
  --spacing-canvas-margin: 8px;
  --container-body: 576px;
}

:root {
  --type-display-font-style: normal;
  --type-display-text-transform: none;
  --type-display-font-feature-settings: normal;
  --type-display-font-variation-settings: normal;
  --type-body-font-style: normal;
  --type-body-text-transform: none;
  --type-body-font-feature-settings: normal;
  --type-body-font-variation-settings: normal;
  --type-caption-font-style: italic;
  --type-caption-text-transform: none;
  --type-caption-font-feature-settings: normal;
  --type-caption-font-variation-settings: normal;
}
```
