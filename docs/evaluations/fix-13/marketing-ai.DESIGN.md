# Fixture marketing - Style Reference

## Visual Identity

A restrained dark interface pairs white, compact typography and a translucent, square-cornered action with a small, vivid gradient media block.

The visual language is sparse and high-contrast: a dark canvas supports white text, while a translucent white action surface and a warm-to-cool gradient provide limited variation. Typography uses an Arial-based stack, with a bold heading, regular body copy, and a smaller UI label. The visible content is arranged in a horizontally aligned row with generous outer padding and a modest inter-item gap.

The composition feels direct and utilitarian, relying on contrast and open space rather than layered decoration. A clear typographic distinction gives the heading emphasis without changing the overall neutral sans-serif character. The action reads as a light, translucent rectangle against the dark field; the adjacent gradient block supplies the strongest chromatic expression.

## Color System

| Semantic token | Color | Use | Palette reference |
| --- | --- | --- | --- |
| --color-surface-canvas | #20242b | Surface canvas | --color-palette-canvas |
| --color-primary-text | #ffffff | Primary text | --color-palette-text |
| --color-action-label | #ffffff | Action label | --color-palette-text |
| --color-accent-icon-stroke | #ffffff | Accent icon stroke | --color-palette-text |
| --color-accent-action-fill | rgba(255, 255, 255, 0.3) | Accent action fill | --color-palette-action-fill |

| Content | Foreground | Surface layers (nearest first) |
| --- | --- | --- |
| H1 | --color-palette-text | --color-palette-canvas |
| Body | --color-palette-text | --color-palette-canvas |
| Label | --color-palette-text | --color-palette-action-fill over --color-palette-canvas |

## Typography

| Style | Use | Typeface stack | Size / line height | Weight / style | Tracking / transform | Font settings |
| --- | --- | --- | --- | --- | --- | --- |
| Large heading | H1 | Arial, sans-serif | 32px / 24px | 700 / normal | normal / none | normal / normal |
| Body | Body | Arial, sans-serif | 16px / 24px | 400 / normal | normal / none | normal / normal |
| Ui label | Label | Arial | 13.3333px / normal | 400 / normal | normal / none | normal / normal |

Apply each type style as a complete combination to preserve the relationship between hierarchy and reading rhythm.

## Spacing & Density

| Property | Value | Use |
| --- | --- | --- |
| margin | 16px 40px | Media |
| padding | 38px | Layout |
| margin | 21.44px 0px | H1 |
| gap | 19px | Layout |
| padding | 9px 19px | Action controls |
| margin | 16px 0px | Body |
| margin | 8px | Canvas |

## Shapes & Borders

| Radius | Shape | Use |
| --- | --- | --- |
| 0px | Exact | Action controls |

## Surfaces & Elevation

| Surface purpose | Color |
| --- | --- |
| Canvas | #20242b |

## Layout System

| Region | Arrangement and constraints | Content |
| --- | --- | --- |
| Layout | display: flex; padding: 38px; gap: 19px; row-gap: 19px; column-gap: 19px; flex-direction: row; flex-wrap: nowrap; align-items: center; text-align: start | Element → Media |

Preserve grouping, alignment and content relationships as the available width changes. Adapt containers to the application's content.

## Component Specifications

### Action controls

| Part | Inside | Construction and styling |
| --- | --- | --- |
| Container | — | display: inline-block; box-sizing: border-box; padding: 9px 19px; text-align: center; border-radius: 0px; box-shadow: none; border-width: 0px; background-color: var(--color-accent-action-fill) — rgba(255, 255, 255, 0.3); color: var(--color-action-label) — #ffffff |
| Leading icon | Container | display: inline; text-align: center; overflow: hidden; stroke-width: 2px; stroke-linecap: butt; stroke-linejoin: miter; fill: none; stroke: var(--color-accent-icon-stroke) — #ffffff; width: 20px; height: 20px; Visual proportions: 20 × 20 px |
| Label | Container | display: inline; text-align: center; Typography: Ui label; color: var(--color-action-label) — #ffffff |

Styling example for the first variant. The numbered child classes correspond to the parts in their listed order, starting at zero with the container.

```css
.design-cta {
  display: inline-block;
  padding: 9px 19px;
  border-radius: 0px;
  box-shadow: none;
  border-width: 0px;
  background-color: var(--color-accent-action-fill);
  color: var(--color-action-label);
}

.design-cta .design-leading-icon-1 {
  display: inline;
  stroke-width: 2px;
  stroke-linecap: butt;
  stroke-linejoin: miter;
  fill: none;
  stroke: var(--color-accent-icon-stroke);
  width: 20px;
  height: 20px;
}

.design-cta .design-label-2 {
  display: inline;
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

### Media

| Part | Inside | Construction and styling |
| --- | --- | --- |
| Container | — | display: block; margin: 16px 40px; text-align: start; background-image: linear-gradient(135deg, rgb(204, 102, 51), rgb(34, 68, 136)); padding: 0px; border-radius: 0px; box-shadow: none; color: var(--color-primary-text) — #ffffff; width: 180px; height: 150px |

Keep the part hierarchy and internal alignment. Let content determine size where no size constraint is specified.

## Iconography

| Size (px) | Treatment |
| --- | --- |
| 20 × 20 | stroke-width: 2px; stroke-linecap: butt; stroke-linejoin: miter; color: rgb(255, 255, 255); stroke: rgb(255, 255, 255) |

## Imagery & Art Direction

A crisp rectangular block with no visible rounding, filled by a diagonal gradient that transitions from warm orange at the upper-left toward muted blue at the lower-right. It sits against a dark, otherwise quiet field.

| Medium | Proportions (px) | Treatment |
| --- | --- | --- |
| Media | 180 × 150 | background-image: linear-gradient(135deg, rgb(204, 102, 51), rgb(34, 68, 136)); object-fit: fill; object-position: 50% 50% |

## Design Guidelines

- Keep action fill and action label colors paired. Reserve their treatment for interactive controls and use the canvas and surface roles for surrounding content.

- Use 19px for the related grouping intervals specified above and retain 38px for the layout padding. Keep container and internal spacing independent.

- Group related text and visual material in a clear row when the available space supports it, aligning the items along a shared center line.

- Use generous container inset and a smaller, consistent gap between neighboring elements to distinguish outer breathing room from internal rhythm.

- Keep the text column and media block visually separate; avoid adding borders or elevation where the composition already has strong contrast.

- Use the heading’s weight and size to establish hierarchy, with regular body text beneath it and a smaller label treatment reserved for compact controls.

- Let the dark canvas remain visually quiet so that white text and the gradient block retain prominence.

- For the target project, keep icon and label aligned as a single action and ensure the icon is decorative when the label already communicates the action, or provide an accessible name when it acts alone.

- For the target project, let the horizontal grouping wrap or stack when its contents no longer fit comfortably; preserve readable text measure, adequate spacing, and a sensible media size at narrow widths.

- For the target project, retain the gradient as a CSS background when the visual is decorative; if it conveys information, provide equivalent text or another accessible representation.

- Use the dark canvas as a quiet backdrop and white for prominent text.

- The heading is bold and larger than the regular body copy, while both share the Arial, sans-serif stack and white text. Preserve this simple contrast when adapting text-led areas; choose line-height for the target content rather than copying the unusually tight heading value by default.

- The CTA combines a semi-transparent white fill, white label, square corners, and a leading outlined icon.

- A rectangular media area uses a diagonal gradient moving from warm orange toward cool blue, without a border, shadow, or corner rounding. Treat it as a contained visual accent and adapt its dimensions to the target content.

- The content grouping uses a row layout, centered cross-axis alignment, consistent gap, and substantial inset padding. It keeps text and media distinct while aligning them as one compact unit; this is a composition pattern, not a required page structure.

## AI Agent Implementation Guide

- Start with the target application's functional requirements and accessibility needs.

- For faithful reproduction, preserve the documented construction of Action controls, Media. Maintain their part relationships, proportions, type styles, boundaries and spacing.

- For adaptation, reuse the semantic colors and complete type styles. Choose the documented roles that match the target content and preserve their hierarchy.

- For new components, start from the closest existing family and extend its internal spacing and surface treatment. Adapt composition to fit the target content and preserve keyboard access.

- Use the layout constraints to structure unfamiliar pages; let content and available space determine the final arrangement.

## Implementation Tokens

### CSS custom properties

```css
:root {
  --color-palette-canvas: #20242b;
  --color-palette-text: #ffffff;
  --color-palette-action-fill: rgba(255, 255, 255, 0.3);
  --color-surface-canvas: var(--color-palette-canvas);
  --color-primary-text: var(--color-palette-text);
  --color-action-label: var(--color-palette-text);
  --color-accent-icon-stroke: var(--color-palette-text);
  --color-accent-action-fill: var(--color-palette-action-fill);
  --font-large-heading: Arial, sans-serif;
  --text-large-heading: 32px;
  --font-weight-large-heading: 700;
  --leading-large-heading: 24px;
  --tracking-large-heading: normal;
  --type-large-heading-font-style: normal;
  --type-large-heading-text-transform: none;
  --type-large-heading-font-feature-settings: normal;
  --type-large-heading-font-variation-settings: normal;
  --font-body: Arial, sans-serif;
  --text-body: 16px;
  --font-weight-body: 400;
  --leading-body: 24px;
  --tracking-body: normal;
  --type-body-font-style: normal;
  --type-body-text-transform: none;
  --type-body-font-feature-settings: normal;
  --type-body-font-variation-settings: normal;
  --font-ui-label: Arial;
  --text-ui-label: 13.3333px;
  --font-weight-ui-label: 400;
  --leading-ui-label: normal;
  --tracking-ui-label: normal;
  --type-ui-label-font-style: normal;
  --type-ui-label-text-transform: none;
  --type-ui-label-font-feature-settings: normal;
  --type-ui-label-font-variation-settings: normal;
  --spacing-layout-padding: 38px;
  --spacing-layout-gap: 19px;
  --spacing-canvas-margin: 8px;
  --radius-cta-exact: 0px;
}
```

### Tailwind CSS v4

```css
@theme static {
  --color-palette-canvas: #20242b;
  --color-palette-text: #ffffff;
  --color-palette-action-fill: rgba(255, 255, 255, 0.3);
  --color-surface-canvas: var(--color-palette-canvas);
  --color-primary-text: var(--color-palette-text);
  --color-action-label: var(--color-palette-text);
  --color-accent-icon-stroke: var(--color-palette-text);
  --color-accent-action-fill: var(--color-palette-action-fill);
  --font-large-heading: Arial, sans-serif;
  --text-large-heading: 32px;
  --font-weight-large-heading: 700;
  --leading-large-heading: 24px;
  --tracking-large-heading: normal;
  --font-body: Arial, sans-serif;
  --text-body: 16px;
  --font-weight-body: 400;
  --leading-body: 24px;
  --tracking-body: normal;
  --font-ui-label: Arial;
  --text-ui-label: 13.3333px;
  --font-weight-ui-label: 400;
  --leading-ui-label: normal;
  --tracking-ui-label: normal;
  --spacing-layout-padding: 38px;
  --spacing-layout-gap: 19px;
  --spacing-canvas-margin: 8px;
  --radius-cta-exact: 0px;
}

:root {
  --type-large-heading-font-style: normal;
  --type-large-heading-text-transform: none;
  --type-large-heading-font-feature-settings: normal;
  --type-large-heading-font-variation-settings: normal;
  --type-body-font-style: normal;
  --type-body-text-transform: none;
  --type-body-font-feature-settings: normal;
  --type-body-font-variation-settings: normal;
  --type-ui-label-font-style: normal;
  --type-ui-label-text-transform: none;
  --type-ui-label-font-feature-settings: normal;
  --type-ui-label-font-variation-settings: normal;
}
```
