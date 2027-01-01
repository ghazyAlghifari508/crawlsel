# Fixture dense - Style Reference

## Visual Identity

Build the visual foundation around the #e7edf2 canvas. Use #24364a for action emphasis within that palette.

## Color System

| Semantic token | Color | Use | Palette reference |
| --- | --- | --- | --- |
| --color-canvas | #e7edf2 | Canvas | --color-palette-canvas |
| --color-text | #24364a | Text | --color-palette-text |
| --color-border | #24364a | Border | --color-palette-text |
| --color-action-fill | #24364a | Action fill | --color-palette-text |
| --color-surface | #ffffff | Surface | --color-palette-surface |
| --color-action-label | #ffffff | Action label | --color-palette-surface |
| --color-text-2 | #ffffff | Text | --color-palette-surface |
| --color-surface-2 | #446699 | Surface | --color-palette-surface-2 |
| --color-text-3 | #000000 | Text | --color-palette-text-2 |
| --color-border-2 | #767676 | Border | --color-palette-border |

| Content | Foreground | Surface layers (nearest first) |
| --- | --- | --- |
| H1 | --color-palette-text | --color-palette-canvas |
| H2 | --color-palette-text | --color-palette-surface |
| Label | --color-palette-surface | --color-palette-text |
| Tab | --color-palette-surface | --color-palette-surface-2 |
| Action controls | --color-palette-surface | --color-palette-text |
| Element | --color-palette-text | --color-palette-surface |

## Typography

| Style | Use | Typeface stack | Size / line height | Weight / style | Tracking / transform | Font settings |
| --- | --- | --- | --- | --- | --- | --- |
| Large heading | H1 | Arial, sans-serif | 28px / 20px | 700 / normal | normal / none | normal / normal |
| Subheading | H2 | Arial, sans-serif | 21px / 20px | 700 / normal | normal / none | normal / normal |
| Ui label | Label, Tab, Input, Action controls | Arial | 13.3333px / normal | 400 / normal | normal / none | normal / normal |
| Element text | Element | Arial, sans-serif | 16px / normal | 400 / normal | normal / none | normal / normal |

Apply each type style as a complete combination to preserve the relationship between hierarchy and reading rhythm.

## Spacing & Density

| Property | Value | Use |
| --- | --- | --- |
| gap | 7px | Layout, Action controls, Tab |
| padding | 1px 6px | Action controls, Tab |
| margin | 17.43px 0px | H2 |
| padding | 14px | Card |
| padding | 21px | Layout |
| margin | 18.76px 0px | H1 |
| margin | 8px | Canvas |
| padding | 1px 2px | Input |

## Shapes & Borders

| Radius | Shape | Use |
| --- | --- | --- |
| 999px | Pill | Action controls |
| 5px | Exact | Card |
| 0px | Exact | Input |

| Width | Style | Color | Use |
| --- | --- | --- | --- |
| 1px | solid | #24364a | Card |
| 2px | inset | #767676 | Input |

## Surfaces & Elevation

| Surface purpose | Color |
| --- | --- |
| Canvas | #e7edf2 |
| Surface | #ffffff |
| Surface | #446699 |

## Layout System

| Region | Arrangement and constraints | Content |
| --- | --- | --- |
| Layout | display: grid; padding: 21px; gap: 7px; row-gap: 7px; column-gap: 7px; text-align: start | Card → Card |

Preserve grouping, alignment and content relationships as the available width changes. Adapt containers to the application's content.

## Component Specifications

### Card

| Shared container property | Value |
| --- | --- |
| display | block |
| padding | 14px |
| text-align | start |
| border-radius | 5px |
| border-top-width | 1px |
| border-top-style | solid |
| border-right-width | 1px |
| border-right-style | solid |
| border-bottom-width | 1px |
| border-bottom-style | solid |
| border-left-width | 1px |
| border-left-style | solid |

#### Variant 1

| Part | Inside | Construction and styling |
| --- | --- | --- |
| Container | — | background-color: var(--color-surface) — #ffffff; color: var(--color-text) — #24364a; border-top-color: var(--color-border) — #24364a; border-right-color: var(--color-border) — #24364a; border-bottom-color: var(--color-border) — #24364a; border-left-color: var(--color-border) — #24364a |
| Heading | Container | display: block; margin: 17.43px 0px; text-align: start; Typography: Subheading; color: var(--color-text) — #24364a |
| Control | Container | display: inline-flex; box-sizing: border-box; padding: 1px 6px; gap: 7px; row-gap: 7px; column-gap: 7px; flex-direction: row; flex-wrap: nowrap; flex-grow: 0; align-items: center; text-align: center; border-radius: 999px; background-color: var(--color-palette-text) — #24364a; color: var(--color-text-2) — #ffffff; height: 30px |
| Supporting text | Control | display: block; text-align: center; Typography: Ui label; color: var(--color-text-2) — #ffffff |
| Control 2 | Container | display: inline-flex; box-sizing: border-box; padding: 1px 6px; gap: 7px; row-gap: 7px; column-gap: 7px; flex-direction: row; flex-wrap: nowrap; flex-grow: 0; align-items: center; text-align: center; border-radius: 9999px; Typography: Ui label; background-color: var(--color-palette-text) — #24364a; color: var(--color-text-2) — #ffffff; height: 30px |
| Control 3 | Container | display: inline-flex; box-sizing: border-box; padding: 1px 6px; gap: 7px; row-gap: 7px; column-gap: 7px; flex-direction: row; flex-wrap: nowrap; flex-grow: 0; align-items: center; text-align: center; Typography: Ui label; background-color: var(--color-surface-2) — #446699; color: var(--color-text-2) — #ffffff; height: 30px |

| Part | Interaction | Style changes |
| --- | --- | --- |
| Control | hover | background-color: rgb(170, 85, 0) |
| Control | hover | background-color: rgb(170, 85, 0) |
| Control | hover | background-color: rgb(170, 85, 0) |

#### Variant 2

| Part | Inside | Construction and styling |
| --- | --- | --- |
| Container | — | background-color: var(--color-surface) — #ffffff; color: var(--color-text) — #24364a; border-top-color: var(--color-border) — #24364a; border-right-color: var(--color-border) — #24364a; border-bottom-color: var(--color-border) — #24364a; border-left-color: var(--color-border) — #24364a |
| Heading | Container | display: block; margin: 17.43px 0px; text-align: start; Typography: Subheading; color: var(--color-text) — #24364a |
| Control | Container | display: inline-block; box-sizing: border-box; padding: 1px 2px; text-align: start; overflow: clip; border-top-width: 2px; border-top-style: inset; border-right-width: 2px; border-right-style: inset; border-bottom-width: 2px; border-bottom-style: inset; border-left-width: 2px; border-left-style: inset; Typography: Ui label; background-color: var(--color-surface) — #ffffff; color: var(--color-text-3) — #000000; border-top-color: var(--color-border-2) — #767676; border-right-color: var(--color-border-2) — #767676; border-bottom-color: var(--color-border-2) — #767676; border-left-color: var(--color-border-2) — #767676 |
| Control 2 | Container | display: table; box-sizing: border-box; text-align: start; color: var(--color-text) — #24364a |
| Container 2 | Control 2 | display: table-row-group; text-align: start |
| Container 3 | Container 2 | display: table-row; text-align: start |
| Supporting text | Container 3 | display: table-cell; padding: 1px; text-align: start; Typography: Element text; color: var(--color-text) — #24364a |

Styling example for the first variant. The numbered child classes correspond to the parts in their listed order, starting at zero with the container.

```css
.design-card {
  display: block;
  padding: 14px;
  border-radius: 5px;
  border-top-width: 1px;
  border-top-style: solid;
  border-right-width: 1px;
  border-right-style: solid;
  border-bottom-width: 1px;
  border-bottom-style: solid;
  border-left-width: 1px;
  border-left-style: solid;
  box-shadow: none;
  background-color: var(--color-surface);
  color: var(--color-text);
  border-top-color: var(--color-border);
  border-right-color: var(--color-border);
  border-bottom-color: var(--color-border);
  border-left-color: var(--color-border);
}

.design-card .design-heading-1 {
  display: block;
  margin: 17.43px 0px;
  color: var(--color-text);
  font-family: Arial, sans-serif;
  font-size: 21px;
  font-weight: 700;
  line-height: 20px;
  letter-spacing: normal;
  font-style: normal;
  text-transform: none;
  font-feature-settings: normal;
  font-variation-settings: normal;
}

.design-card .design-control-2 {
  display: inline-flex;
  padding: 1px 6px;
  gap: 7px;
  row-gap: 7px;
  column-gap: 7px;
  align-items: center;
  border-radius: 999px;
  background-color: var(--color-palette-text);
  color: var(--color-text-2);
  height: 30px;
}

.design-card .design-supporting-text-3 {
  display: block;
  color: var(--color-text-2);
  font-family: Arial;
  font-size: 13.3333px;
  font-weight: 400;
  line-height: normal;
  letter-spacing: normal;
  font-style: normal;
  text-transform: none;
  font-feature-settings: normal;
  font-variation-settings: normal;
}

.design-card .design-control-4 {
  display: inline-flex;
  padding: 1px 6px;
  gap: 7px;
  row-gap: 7px;
  column-gap: 7px;
  align-items: center;
  border-radius: 9999px;
  background-color: var(--color-palette-text);
  color: var(--color-text-2);
  height: 30px;
  font-family: Arial;
  font-size: 13.3333px;
  font-weight: 400;
  line-height: normal;
  letter-spacing: normal;
  font-style: normal;
  text-transform: none;
  font-feature-settings: normal;
  font-variation-settings: normal;
}

.design-card .design-control-5 {
  display: inline-flex;
  padding: 1px 6px;
  gap: 7px;
  row-gap: 7px;
  column-gap: 7px;
  align-items: center;
  background-color: var(--color-surface-2);
  color: var(--color-text-2);
  height: 30px;
  font-family: Arial;
  font-size: 13.3333px;
  font-weight: 400;
  line-height: normal;
  letter-spacing: normal;
  font-style: normal;
  text-transform: none;
  font-feature-settings: normal;
  font-variation-settings: normal;
}
```

Keep the part hierarchy and internal alignment. Let content determine size where no size constraint is specified.

### Action controls

| Shared container property | Value |
| --- | --- |
| display | inline-flex |
| box-sizing | border-box |
| padding | 1px 6px |
| gap | 7px |
| row-gap | 7px |
| column-gap | 7px |
| flex-direction | row |
| flex-wrap | nowrap |
| flex-grow | 0 |
| align-items | center |
| text-align | center |

#### Variant 1

| Part | Inside | Construction and styling |
| --- | --- | --- |
| Container | — | border-radius: 999px; background-color: var(--color-action-fill) — #24364a; color: var(--color-action-label) — #ffffff; height: 30px |
| Label | Container | display: block; text-align: center; Typography: Ui label; color: var(--color-action-label) — #ffffff |

| Part | Interaction | Style changes |
| --- | --- | --- |
| Root | hover | background-color: rgb(170, 85, 0) |

#### Variant 2

| Part | Inside | Construction and styling |
| --- | --- | --- |
| Container | — | border-radius: 9999px; Typography: Ui label; background-color: var(--color-action-fill) — #24364a; color: var(--color-action-label) — #ffffff; height: 30px |

| Part | Interaction | Style changes |
| --- | --- | --- |
| Root | hover | background-color: rgb(170, 85, 0) |

Styling example for the first variant. The numbered child classes correspond to the parts in their listed order, starting at zero with the container.

```css
.design-cta {
  display: inline-flex;
  padding: 1px 6px;
  gap: 7px;
  row-gap: 7px;
  column-gap: 7px;
  align-items: center;
  border-radius: 999px;
  box-shadow: none;
  border-width: 0px;
  background-color: var(--color-action-fill);
  color: var(--color-action-label);
  height: 30px;
}

.design-cta .design-label-1 {
  display: block;
  color: var(--color-action-label);
  font-family: Arial;
  font-size: 13.3333px;
  font-weight: 400;
  line-height: normal;
  letter-spacing: normal;
  font-style: normal;
  text-transform: none;
  font-feature-settings: normal;
  font-variation-settings: normal;
}
```

Keep the part hierarchy and internal alignment. Let content determine size where no size constraint is specified.

### Tab

| Part | Inside | Construction and styling |
| --- | --- | --- |
| Container | — | display: inline-flex; box-sizing: border-box; padding: 1px 6px; gap: 7px; row-gap: 7px; column-gap: 7px; flex-direction: row; flex-wrap: nowrap; flex-grow: 0; align-items: center; text-align: center; border-radius: 0px; box-shadow: none; Typography: Ui label; background-color: var(--color-surface-2) — #446699; color: var(--color-text-2) — #ffffff; height: 30px |

State attributes: aria-selected: true.

| Part | Interaction | Style changes |
| --- | --- | --- |
| Root | hover | background-color: rgb(170, 85, 0) |

Keep the part hierarchy and internal alignment. Let content determine size where no size constraint is specified.

### Input

| Part | Inside | Construction and styling |
| --- | --- | --- |
| Container | — | display: inline-block; box-sizing: border-box; padding: 1px 2px; text-align: start; overflow: clip; border-top-width: 2px; border-top-style: inset; border-right-width: 2px; border-right-style: inset; border-bottom-width: 2px; border-bottom-style: inset; border-left-width: 2px; border-left-style: inset; border-radius: 0px; box-shadow: none; Typography: Ui label; background-color: var(--color-surface) — #ffffff; color: var(--color-text-3) — #000000; border-top-color: var(--color-border-2) — #767676; border-right-color: var(--color-border-2) — #767676; border-bottom-color: var(--color-border-2) — #767676; border-left-color: var(--color-border-2) — #767676 |

Styling example for the first variant. The numbered child classes correspond to the parts in their listed order, starting at zero with the container.

```css
.design-input {
  display: inline-block;
  padding: 1px 2px;
  border-top-width: 2px;
  border-top-style: inset;
  border-right-width: 2px;
  border-right-style: inset;
  border-bottom-width: 2px;
  border-bottom-style: inset;
  border-left-width: 2px;
  border-left-style: inset;
  border-radius: 0px;
  box-shadow: none;
  background-color: var(--color-surface);
  color: var(--color-text-3);
  border-top-color: var(--color-border-2);
  border-right-color: var(--color-border-2);
  border-bottom-color: var(--color-border-2);
  border-left-color: var(--color-border-2);
  font-family: Arial;
  font-size: 13.3333px;
  font-weight: 400;
  line-height: normal;
  letter-spacing: normal;
  font-style: normal;
  text-transform: none;
  font-feature-settings: normal;
  font-variation-settings: normal;
}
```

Keep the part hierarchy and internal alignment. Let content determine size where no size constraint is specified.

### Table

| Part | Inside | Construction and styling |
| --- | --- | --- |
| Container | — | display: table; box-sizing: border-box; text-align: start; padding: 0px; border-radius: 0px; box-shadow: none; color: var(--color-text) — #24364a |
| Container 2 | Container | display: table-row-group; text-align: start |
| Container 3 | Container 2 | display: table-row; text-align: start |
| Supporting text | Container 3 | display: table-cell; padding: 1px; text-align: start; Typography: Element text; color: var(--color-text) — #24364a |

Keep the part hierarchy and internal alignment. Let content determine size where no size constraint is specified.

## Responsive Design

| Component | Property | Behavior at available widths |
| --- | --- | --- |
| Layout | grid-template-columns | 1000px wide · light (1): 467.5px 467.5px → 400px wide · light (2): 342px |

Use these relationships to adapt regions between narrow and wide layouts. Choose breakpoints based on the target content.

## Design Guidelines

- Keep action fill and action label colors paired. Reserve their treatment for interactive controls and use the canvas and surface roles for surrounding content.

- Preserve the distinct corner treatments for Action controls, Card, Input when extending these families.

- Use 7px for the related grouping intervals specified above and retain 21px for the layout padding. Keep container and internal spacing independent.

- Extend the documented border treatments to comparable boundaries; preserve the existing surface colors and avoid adding a new depth hierarchy without a functional reason.

## AI Agent Implementation Guide

- Start with the target application's functional requirements and accessibility needs.

- For faithful reproduction, preserve the documented construction of Card, Action controls, Tab, Input, Table. Maintain their part relationships, proportions, type styles, boundaries and spacing.

- For adaptation, reuse the semantic colors and complete type styles. Choose the documented roles that match the target content and preserve their hierarchy.

- For new components, start from the closest existing family and extend its internal spacing and surface treatment. Adapt composition to fit the target content and preserve keyboard access.

- Use the layout constraints to structure unfamiliar pages; let content and available space determine the final arrangement.

## Implementation Tokens

Shared tokens apply across contexts. Context-suffixed tokens describe the specific viewport or appearance indicated.

### CSS custom properties

```css
:root {
  --color-palette-canvas: #e7edf2;
  --color-palette-text: #24364a;
  --color-palette-surface: #ffffff;
  --color-palette-surface-2: #446699;
  --color-palette-text-2: #000000;
  --color-palette-border: #767676;
  --color-canvas: var(--color-palette-canvas);
  --color-text: var(--color-palette-text);
  --color-border: var(--color-palette-text);
  --color-action-fill: var(--color-palette-text);
  --color-surface: var(--color-palette-surface);
  --color-action-label: var(--color-palette-surface);
  --color-text-2: var(--color-palette-surface);
  --color-surface-2: var(--color-palette-surface-2);
  --color-text-3: var(--color-palette-text-2);
  --color-border-2: var(--color-palette-border);
  --font-large-heading: Arial, sans-serif;
  --text-large-heading: 28px;
  --font-weight-large-heading: 700;
  --leading-large-heading: 20px;
  --tracking-large-heading: normal;
  --type-large-heading-font-style: normal;
  --type-large-heading-text-transform: none;
  --type-large-heading-font-feature-settings: normal;
  --type-large-heading-font-variation-settings: normal;
  --font-subheading: Arial, sans-serif;
  --text-subheading: 21px;
  --font-weight-subheading: 700;
  --leading-subheading: 20px;
  --tracking-subheading: normal;
  --type-subheading-font-style: normal;
  --type-subheading-text-transform: none;
  --type-subheading-font-feature-settings: normal;
  --type-subheading-font-variation-settings: normal;
  --font-ui-label: Arial;
  --text-ui-label: 13.3333px;
  --font-weight-ui-label: 400;
  --leading-ui-label: normal;
  --tracking-ui-label: normal;
  --type-ui-label-font-style: normal;
  --type-ui-label-text-transform: none;
  --type-ui-label-font-feature-settings: normal;
  --type-ui-label-font-variation-settings: normal;
  --font-element-text: Arial, sans-serif;
  --text-element-text: 16px;
  --font-weight-element-text: 400;
  --leading-element-text: normal;
  --tracking-element-text: normal;
  --type-element-text-font-style: normal;
  --type-element-text-text-transform: none;
  --type-element-text-font-feature-settings: normal;
  --type-element-text-font-variation-settings: normal;
  --spacing-layout-gap: 7px;
  --spacing-card-padding: 14px;
  --spacing-layout-padding: 21px;
  --spacing-canvas-margin: 8px;
  --radius-cta-pill: 999px;
  --radius-card-exact: 5px;
  --radius-input-exact: 0px;
  --border-card-width: 1px;
  --border-card-style: solid;
  --border-card-color: #24364a;
  --border-input-width: 2px;
  --border-input-style: inset;
  --border-input-color: #767676;
}
```

### Tailwind CSS v4

```css
@theme static {
  --color-palette-canvas: #e7edf2;
  --color-palette-text: #24364a;
  --color-palette-surface: #ffffff;
  --color-palette-surface-2: #446699;
  --color-palette-text-2: #000000;
  --color-palette-border: #767676;
  --color-canvas: var(--color-palette-canvas);
  --color-text: var(--color-palette-text);
  --color-border: var(--color-palette-text);
  --color-action-fill: var(--color-palette-text);
  --color-surface: var(--color-palette-surface);
  --color-action-label: var(--color-palette-surface);
  --color-text-2: var(--color-palette-surface);
  --color-surface-2: var(--color-palette-surface-2);
  --color-text-3: var(--color-palette-text-2);
  --color-border-2: var(--color-palette-border);
  --font-large-heading: Arial, sans-serif;
  --text-large-heading: 28px;
  --font-weight-large-heading: 700;
  --leading-large-heading: 20px;
  --tracking-large-heading: normal;
  --font-subheading: Arial, sans-serif;
  --text-subheading: 21px;
  --font-weight-subheading: 700;
  --leading-subheading: 20px;
  --tracking-subheading: normal;
  --font-ui-label: Arial;
  --text-ui-label: 13.3333px;
  --font-weight-ui-label: 400;
  --leading-ui-label: normal;
  --tracking-ui-label: normal;
  --font-element-text: Arial, sans-serif;
  --text-element-text: 16px;
  --font-weight-element-text: 400;
  --leading-element-text: normal;
  --tracking-element-text: normal;
  --spacing-layout-gap: 7px;
  --spacing-card-padding: 14px;
  --spacing-layout-padding: 21px;
  --spacing-canvas-margin: 8px;
  --radius-cta-pill: 999px;
  --radius-card-exact: 5px;
  --radius-input-exact: 0px;
}

:root {
  --type-large-heading-font-style: normal;
  --type-large-heading-text-transform: none;
  --type-large-heading-font-feature-settings: normal;
  --type-large-heading-font-variation-settings: normal;
  --type-subheading-font-style: normal;
  --type-subheading-text-transform: none;
  --type-subheading-font-feature-settings: normal;
  --type-subheading-font-variation-settings: normal;
  --type-ui-label-font-style: normal;
  --type-ui-label-text-transform: none;
  --type-ui-label-font-feature-settings: normal;
  --type-ui-label-font-variation-settings: normal;
  --type-element-text-font-style: normal;
  --type-element-text-text-transform: none;
  --type-element-text-font-feature-settings: normal;
  --type-element-text-font-variation-settings: normal;
  --border-card-width: 1px;
  --border-card-style: solid;
  --border-card-color: #24364a;
  --border-input-width: 2px;
  --border-input-style: inset;
  --border-input-color: #767676;
}
```
