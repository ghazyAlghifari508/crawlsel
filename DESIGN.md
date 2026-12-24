\# Wonder: AI design tool that works with your agents - Style Reference

\## Overview & Capture Confidence

**Source:** [https://wonder.design/](https://wonder.design/) · captured 2026-12-23T11:40:28.937Z

**Requested scope:** viewport desktop; theme auto; focus complete; depth standard; code reference both.

**Analysis status:** 250 visible elements measured across 1 capture; AI synthesis unavailable, so this is a measurement-only document.

The AI synthesis step did not produce a narrative for this capture. AI synthesis is unavailable or did not run. Available measurements remain usable within the capture scope, not a complete website specification.

\- Prose cites measurement 1440px, which was not measured.

**Verified contexts:** Desktop 1440x900 (unknown).

**Not verified:** the page appearance — the measured canvas could not establish light or dark, so the theme is reported as unknown; a second viewport — only 1440x900 was measured, so no responsive rule is established; interaction states (hover, focus, disabled) and content outside the sampled elements.

\## AI Agent Implementation Guide

**Quick reference**

\- text: `#ffffff`

\- surface: not measured

\- action fill: not measured

\- primary action: not measured

\- base spacing unit: not measured

**Design brief**

\### Visual direction

\- text in `#ffffff`; type set in interDigits.

\### Typography hierarchy

\- Families: interDigits, Uncut Sans Variable, JetBrainsMono.

\- Measured steps (largest first): Display 42px/43.68px · 600 · tracking -1.05px; Large heading 34px/37.4px · 600 · tracking -0.85px; Heading 26px/29.9px · 500 · tracking -0.26px; Subheading 18px/25.2px · 500; Body 16px/24px · 400.

\- Keep this size order; do not flatten display and body into a single step.

\### Color roles

\- Text: `#ffffff` (Base text; role unproven).

\- Surface: `#2f2f2f` (Surface; role unproven); `#1e1e1e` (Surface; role unproven); `#fbfbfb` (Surface; role unproven).

\- Assign colour by role; a measured value whose role the capture did not prove is not a palette decision.

\### Surfaces & elevation

\- Elevation: `lab(100 0 0 / 0.08) 0px 0px 0px 1px inset` (cta); `rgba(255, 255, 255, 0.32) 0px 1px 0px 0px inset, rgba(255, 255, 255, 0.1) 0px 0px 0px 1px inset` (cta); `rgba(0, 0, 0, 0.15) 0px 0px 7.50867px 0px` (element); `rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(255, 255, 255, 0.1) 0px 0px 0px 1px, rgba(0, 0, 0, 0.5) 0px 30px 80px -20px` (element).

\### Spacing & shapes

\- Measured spacing: `2px` (Element gap); `-1px` (Measured spacing); `4px` (Navigation spacing); `0px 40px` (Measured spacing); `40px` (Measured spacing).

\- Radius by component: buttons `8px`; buttons pill fully rounded; element pill fully rounded; element pill fully rounded; navigation `0px`; navigation `8px`.

\- Keep each component's measured radius; no single radius was measured across those classes.

\### Responsive behaviour

\- Only one viewport (1440px) was measured, so no responsive behaviour is prescribed.

**Operational Guidelines**

1\. **Understand the product first:** decide what the application must do before styling it.

2\. **Treat this document as a style reference:** it describes visual language, not features or content.

3\. **Map styles to existing components:** reuse the application's own component classes instead of inventing equivalents.

4\. **Preserve hierarchy and semantic roles:** keep the measured role of each colour and type step; never promote an inferred role to a measurement.

5\. **Apply only proven responsive differences:** use the values recorded for desktop and mobile, and treat the endpoint widths as observations, not breakpoints.

6\. **Invent no unseen variants:** hover, focus, disabled and intermediate breakpoints were not captured unless stated.

7\. **Copy no proprietary assets:** do not reuse the source site's text, logos, images or brand assets as product content.

8\. **Build the product, not a design showcase:** no palette galleries, token inspectors or design-documentation pages unless the user asks for them.

9\. **Report what this document cannot establish:** treat an uncovered requirement as a new product decision and say it is unknown.

\## Foundations / Shared Tokens

**Theme:** unknown

\### Colors & Semantic Roles

| Semantic Role | Value | Confidence |

| --- | --- | --- |

| Base text | #ffffff | unknown |

| Surface | #2f2f2f | unknown |

| Surface | #1e1e1e | unknown |

| Surface | #fbfbfb | unknown |

\### Typography Scale

| Role | Family | Size | Weight | Line height | Letter spacing |

| --- | --- | --- | --- | --- | --- |

| Display | Uncut Sans Variable | 42px | 600 | 43.68px | -1.05px |

| Large heading | Uncut Sans Variable | 34px | 600 | 37.4px | -0.85px |

| Heading | Uncut Sans Variable | 26px | 500 | 29.9px | -0.26px |

| Subheading | Uncut Sans Variable | 18px | 500 | 25.2px | normal |

| Body | interDigits | 16px | 400 | 24px | normal |

| Body small | interDigits | 14px | 400 | 21px | normal |

| Monospace | JetBrainsMono | 10px | 400 | 15px | 0.5px |

\### Fonts & Type Faces

**interDigits**

\- Roles: Body, Body small

\- Weights: 400, 450, 500

\- Sizes: 18px, 16px, 15px, 14px, 13px

\- Line heights: 24px, 14px, 23.2px, 19.6px, 22.5px, 25.2px, 22.75px, 21px, 19.5px, 19.25px

\- Letter spacing: normal, 2%, 0.14px

\- CSS stack: `interDigits, inter, "inter Fallback", sans-serif`

\- Font loading evidence: 100 900 loaded

**Uncut Sans Variable**

\- Roles: Display, Large heading, Heading, Subheading

\- Weights: 500, 600

\- Sizes: 42px, 39px, 34px, 26px, 18px

\- Line heights: 40.56px, 29.9px, 37.4px, 25.2px, 43.68px

\- Letter spacing: -0.975px, -0.26px, -0.85px, normal, -1.05px

\- CSS stack: `"Uncut Sans Variable", "Uncut Sans", sans-serif`

\- Font loading evidence: 100 900 loaded

**JetBrainsMono**

\- Roles: Monospace

\- Weights: 400

\- Sizes: 12px, 10px

\- Line heights: 16px, 15px

\- Letter spacing: 0.6px, 0.5px

\- CSS stack: `JetBrainsMono, "JetBrainsMono Fallback", monospace`

\- Font loading evidence: 100 900 loaded

\### Spacing & Shapes

| Purpose | Property | Value | Measured on | On scale |

| --- | --- | --- | --- | --- |

| Container max-width | max-width | `100%` | 41 | no |

| Element gap | gap | `2px` | 24 | no |

| Measured spacing | margin | `-1px` | 12 | no |

| Navigation spacing | gap | `4px` | 11 | no |

| Measured spacing | padding | `0px 40px` | 10 | no |

| Measured spacing | padding | `40px` | 10 | no |

| Navigation spacing | padding | `0px 12px` | 10 | no |

| Measured spacing | padding | `0px 66px 14px 24px` | 8 | no |

| Element gap | gap | `8px` | 7 | no |

| Container max-width | max-width | `1280px` | 6 | no |

| Measured spacing | padding | `0px 32px 0px 56px` | 6 | no |

| Measured spacing | margin | `0px 80px` | 5 | no |

| Measured spacing | margin | `0px 0px 12px` | 5 | no |

| Container max-width | max-width | `460px` | 3 | no |

| Container max-width | max-width | `316px` | 3 | no |

| Element gap | gap | `24px` | 3 | no |

| Container max-width | max-width | `512px` | 2 | no |

| Element gap | gap | `12px` | 2 | no |

| Measured spacing | max-width | `672px` | 1 | no |

| Measured spacing | max-width | `576px` | 1 | no |

| Measured spacing | max-width | `480px` | 1 | no |

| Measured spacing | max-width | `448px` | 1 | no |

| Measured spacing | max-width | `427px` | 1 | no |

| Measured spacing | max-width | `410px` | 1 | no |

| Measured spacing | max-width | `384px` | 1 | no |

| Measured spacing | max-width | `360px` | 1 | no |

| Measured spacing | padding | `40px 40px 16px` | 1 | no |

| Card padding | padding | `32px 0px` | 1 | no |

| Measured spacing | padding | `24px 0px 0px` | 1 | no |

| Measured spacing | max-width | `max-content` | 1 | no |

| Context | Value | Captured in | Measured on |

| --- | --- | --- | --- |

| Buttons | `8px` | single capture | 8 |

| Buttons | `3.35544e+07px` (fully rounded / pill) | single capture | 4 |

| Measured radius | `3.53205e+07px` (fully rounded / pill) | single capture | 4 |

| Measured radius | `3.35544e+07px` (fully rounded / pill) | single capture | 2 |

| Navigation | `0px` | single capture | 8 |

| Navigation | `8px` | single capture | 2 |

\### Elevation

| Shadow | Roles | Measured on | Notes |

| --- | --- | --- | --- |

| `lab(100 0 0 / 0.08) 0px 0px 0px 1px inset` | cta | 4 | Repeated across 4 measured elements. Structure: blur 1px. |

| `rgba(255, 255, 255, 0.32) 0px 1px 0px 0px inset, rgba(255, 255, 255, 0.1) 0px 0px 0px 1px inset` | cta | 3 | Repeated across 3 measured elements. Structure: 2 layers. |

| `rgba(0, 0, 0, 0.15) 0px 0px 7.50867px 0px` | element | 1 | Measured once, so it is not presented as a system elevation. Structure: blur 7.50867px. |

| `rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(255, 255, 255, 0.1) 0px 0px 0px 1px, rgba(0, 0, 0, 0.5) 0px 30px 80px -20px` | element | 1 | Measured once, so it is not presented as a system elevation. Structure: 6 layers. |

\## Component Specifications

**Applies to every measured component:**

\- Do not copy the reference site's text, links, images, or brand assets as product content.

\### Body copy

**Purpose:** Body copy.

**Base style**

\- Corner radius: 0px

\- Gap: normal

**Variant 1** (8 measured samples):

\- Typography: interDigits · 14px · normal

\- Line height: 21px

\- Text color: lab(100 0 0 / 0.7)

\- Padding: 0px 66px 14px 24px

\- Margin: 0px

**Variant 2** (5 measured samples):

\- Typography: JetBrainsMono · 10px · normal

\- Line height: 15px

\- Tracking: 0.5px

\- Text color: lab(100 0 0 / 0.4)

\- Padding: 0px

\- Margin: 0px 0px 12px

**Variant 3** (3 measured samples):

\- Typography: interDigits · 18px · 450

\- Line height: 25.2px

\- Text color: oklab(0.999998 -0.00000980496 0.0000234246 / 0.5)

\- Padding: 0px

\- Margin: 0px

\- Maximum content width: 316px

**Variant 4** (3 measured samples):

\- Typography: interDigits · 18px · 450

\- Line height: 25.2px

\- Text color: oklab(0.999998 -0.00000980496 0.0000234246 / 0.5)

\- Padding: 0px

\- Margin: 0px

\- Maximum content width: 460px

**Variant 5** (3 measured samples):

\- Typography: interDigits · 14px · normal

\- Line height: 22.75px

\- Text color: lab(100 0 0 / 0.7)

\- Padding: 0px

\- Margin: 0px

**Variant 6** (1 measured sample):

\- Typography: interDigits · 16px · normal

\- Line height: 23.2px

\- Text color: lab(100 0 0 / 0.7)

\- Padding: 0px

\- Margin: 0px

\- Maximum content width: 480px

Unseen variants, interaction states, and intermediate breakpoints are not established by this capture.

**Evidence:** Measured on 28 body elements; 11 distinct measured treatments. Role inferred from DOM.

**Notes**

\- Apply these measured values only to components that match this class and capture scope.

\### Buttons and CTAs

**Purpose:** Action controls, such as buttons and calls to action.

**Base style**

\- Margin: 0px

**Variant 1** (4 measured samples):

\- Typography: interDigits · 14px · medium

\- Line height: 14px

\- Tracking: 2%

\- Layout: flex

\- Background: lab(12.072 -0.00000745058 0)

\- Text color: lab(100 0 0)

\- Corner radius: 8px

\- Padding: 0px 12px

\- Gap: 4px

\- Elevation: lab(100 0 0 / 0.08) 0px 0px 0px 1px inset

**Variant 2** (4 measured samples):

\- Typography: interDigits · 16px · normal

\- Line height: 24px

\- Text color: lab(100 0 0)

\- Corner radius: 3.35544e+07px

\- Padding: 0px

\- Gap: normal

**Variant 3** (3 measured samples):

\- Typography: interDigits · 14px · medium

\- Line height: 14px

\- Tracking: 2%

\- Layout: flex

\- Background: oklab(0.540077 0.144746 -0.14589)

\- Text color: rgb(255, 255, 255)

\- Corner radius: 8px

\- Padding: 0px 12px

\- Gap: 4px

\- Elevation: rgba(255, 255, 255, 0.32) 0px 1px 0px 0px inset, rgba(255, 255, 255, 0.1) 0px 0px 0px 1px inset

**Variant 4** (1 measured sample):

\- Typography: interDigits · 14px · normal

\- Line height: 14px

\- Layout: inline-flex

\- Text color: lab(100 0 0 / 0.7)

\- Corner radius: 8px

\- Padding: 0px 12px

\- Gap: 4px

Unseen variants, interaction states, and intermediate breakpoints are not established by this capture.

**Evidence:** Measured on 12 cta elements; 4 distinct measured treatments. Role inferred from DOM.

**Notes**

\- Apply these measured values only to components that match this class and capture scope.

\### Navigation

**Purpose:** Primary site navigation.

**Base style**

\- Margin: 0px

**Variant 1** (3 measured samples):

\- Typography: interDigits · 16px · normal

\- Line height: 24px

\- Layout: list-item

\- Text color: lab(100 0 0)

\- Corner radius: 0px

\- Padding: 0px

\- Gap: normal

**Variant 2** (2 measured samples):

\- Typography: interDigits · 14px · normal

\- Line height: 14px

\- Layout: inline-flex

\- Text color: lab(100 0 0 / 0.7)

\- Corner radius: 8px

\- Padding: 0px 12px

\- Gap: 4px

**Variant 3** (2 measured samples):

\- Typography: interDigits · 14px · normal

\- Line height: 14px

\- Text color: lab(100 0 0 / 0.7)

\- Corner radius: 0px

\- Padding: 0px

\- Gap: normal

**Variant 4** (1 measured sample):

\- Typography: interDigits · 16px · normal

\- Line height: 24px

\- Text color: lab(100 0 0)

\- Corner radius: 0px

\- Padding: 0px

\- Gap: normal

\- Maximum content width: max-content

**Variant 5** (1 measured sample):

\- Typography: interDigits · 16px · normal

\- Line height: 24px

\- Text color: lab(100 0 0)

\- Corner radius: 0px

\- Padding: 0px

\- Gap: normal

**Variant 6** (1 measured sample):

\- Typography: interDigits · 16px · normal

\- Line height: 24px

\- Layout: flex

\- Text color: lab(100 0 0)

\- Corner radius: 0px

\- Padding: 0px

\- Gap: 4px

Unseen variants, interaction states, and intermediate breakpoints are not established by this capture.

**Evidence:** Measured on 10 nav elements; 6 distinct measured treatments. Role inferred from DOM.

**Notes**

\- Apply these measured values only to components that match this class and capture scope.

\### Page sections

**Purpose:** Page section container.

**Base style**

\- Typography: interDigits · 16px · normal

\- Line height: 24px

\- Text color: lab(100 0 0)

\- Corner radius: 0px

\- Gap: normal

\- Margin: 0px

**Variant 1** (5 measured samples):

\- Background: lab(3.6999 0 0)

\- Padding: 0px

**Variant 2** (2 measured samples):

\- Padding: 0px

**Variant 3** (1 measured sample):

\- Padding: 32px 0px

Unseen variants, interaction states, and intermediate breakpoints are not established by this capture.

**Evidence:** Measured on 8 section elements; 3 distinct measured treatments. Role inferred from DOM.

**Notes**

\- Apply these measured values only to components that match this class and capture scope.

\### Section heading

**Purpose:** Section heading.

**Base style**

\- Text color: lab(100 0 0)

\- Corner radius: 0px

\- Padding: 0px

\- Gap: normal

\- Margin: 0px

**Variant 1** (1 measured sample):

\- Typography: Uncut Sans Variable · 26px · medium

\- Line height: 29.9px

\- Tracking: -0.26px

\- Maximum content width: 360px

**Variant 2** (1 measured sample):

\- Typography: Uncut Sans Variable · 34px · semibold

\- Line height: 37.4px

\- Tracking: -0.85px

\- Maximum content width: 384px

**Variant 3** (1 measured sample):

\- Typography: Uncut Sans Variable · 34px · semibold

\- Line height: 37.4px

\- Tracking: -0.85px

\- Maximum content width: 672px

**Variant 4** (1 measured sample):

\- Typography: Uncut Sans Variable · 34px · semibold

\- Line height: 37.4px

\- Tracking: -0.85px

\- Maximum content width: 427px

**Variant 5** (1 measured sample):

\- Typography: Uncut Sans Variable · 42px · semibold

\- Line height: 43.68px

\- Tracking: -1.05px

\- Maximum content width: 512px

Unseen variants, interaction states, and intermediate breakpoints are not established by this capture.

**Evidence:** Measured on 5 h2 elements; 5 distinct measured treatments. Role inferred from DOM.

**Notes**

\- Apply these measured values only to components that match this class and capture scope.

\### Subheading

**Purpose:** Subheading within a section.

**Base style**

\- Text color: lab(100 0 0)

\- Corner radius: 0px

\- Padding: 0px

\- Gap: normal

\- Margin: 0px

**Variant 1** (3 measured samples):

\- Typography: Uncut Sans Variable · 18px · medium

\- Line height: 25.2px

**Variant 2** (1 measured sample):

\- Typography: Uncut Sans Variable · 34px · semibold

\- Line height: 37.4px

\- Tracking: -0.85px

\- Maximum content width: 576px

Unseen variants, interaction states, and intermediate breakpoints are not established by this capture.

**Evidence:** Measured on 4 h3 elements; 2 distinct measured treatments. Role inferred from DOM.

**Notes**

\- Apply these measured values only to components that match this class and capture scope.

\### Main content area

**Purpose:** Main content area.

**Base style**

\- Typography: interDigits · 16px · normal

\- Line height: 24px

\- Text color: lab(100 0 0)

\- Corner radius: 0px

\- Padding: 24px 0px 0px

\- Gap: normal

\- Margin: 0px

This is a single measured observation, not a repeated pattern; it applies to the cited sample only and supports no shared rule.

**Evidence:** Measured on 1 main element; 1 distinct measured treatment. Role inferred from DOM.

**Notes**

\- Apply this recipe only to the measured sample; do not treat it as a shared rule.

\### Hero heading

**Purpose:** Lead hero heading.

**Base style**

\- Typography: Uncut Sans Variable · 39px · semibold

\- Line height: 40.56px

\- Tracking: -0.975px

\- Text color: lab(100 0 0)

\- Corner radius: 0px

\- Padding: 0px

\- Gap: normal

\- Margin: 0px

\- Maximum content width: 512px

This is a single measured observation, not a repeated pattern; it applies to the cited sample only and supports no shared rule.

**Evidence:** Measured on 1 h1 element; 1 distinct measured treatment. Role inferred from DOM.

**Notes**

\- Apply this recipe only to the measured sample; do not treat it as a shared rule.

\## Do's & Don'ts

\### DON'T

\- Do not collapse a component class to one radius: Navigation 0px / 8px were measured on different treatments. *(evidence: Different measured treatments of the same component class used different radii; no single value applies to all of them.)*

\- Do not introduce a font family outside the measured set (interDigits, Uncut Sans Variable, JetBrainsMono). *(evidence: 3 families were measured on rendered text.)*

\## CSS / Tailwind Reference

\### CSS Custom Properties

Generated from validated measurements. These are implementation aliases derived from the capture, not declarations copied from the website's own stylesheet. A role name comes from a usage the capture proved; a `measured` name marks a value whose role the capture could not establish, and browser-default colours are listed as evidence only.

\`\`\`css

:root {

  /* Colors */

  --color-measured-ffffff: #ffffff;

  --color-measured-2f2f2f: #2f2f2f;

  --color-measured-1e1e1e: #1e1e1e;

  --color-measured-fbfbfb: #fbfbfb;

  /* Font families */

  --font-interdigits: interDigits, inter, "inter Fallback", sans-serif;

  --font-uncut-sans-variable: "Uncut Sans Variable", "Uncut Sans", sans-serif;

  --font-jetbrainsmono: JetBrainsMono, "JetBrainsMono Fallback", monospace;

  /* Type scale */

  --text-display: 42px;

  --leading-display: 43.68px;

  --tracking-display: -1.05px;

  --text-large-heading: 34px;

  --leading-large-heading: 37.4px;

  --tracking-large-heading: -0.85px;

  --text-heading: 26px;

  --leading-heading: 29.9px;

  --tracking-heading: -0.26px;

  --text-subheading: 18px;

  --leading-subheading: 25.2px;

  --text-body: 16px;

  --leading-body: 24px;

  --text-body-small: 14px;

  --leading-body-small: 21px;

  --text-monospace: 10px;

  --leading-monospace: 15px;

  --tracking-monospace: 0.5px;

  /* Spacing */

  --spacing-element-gap: 2px;

  --spacing-measured: -1px;

  --spacing-navigation: 4px;

  --spacing-measured-2: 40px;

  --spacing-element-gap-2: 8px;

  --spacing-element-gap-3: 24px;

  --spacing-element-gap-4: 12px;

  /* Container */

  --container-max-width: 100%;

  --container-max-width-2: 1280px;

  --container-max-width-3: 460px;

  --container-max-width-4: 316px;

  --container-max-width-5: 512px;

  /* Radius */

  --radius-buttons: 8px;

  --radius-navigation: 0px;

  --radius-navigation-2: 8px;

}

\`\`\`

\### Tailwind v4

\`\`\`css

@theme {

  /* Colors */

  --color-measured-ffffff: #ffffff;

  --color-measured-2f2f2f: #2f2f2f;

  --color-measured-1e1e1e: #1e1e1e;

  --color-measured-fbfbfb: #fbfbfb;

  /* Font families */

  --font-interdigits: interDigits, inter, "inter Fallback", sans-serif;

  --font-uncut-sans-variable: "Uncut Sans Variable", "Uncut Sans", sans-serif;

  --font-jetbrainsmono: JetBrainsMono, "JetBrainsMono Fallback", monospace;

  /* Type scale */

  --text-display: 42px;

  --leading-display: 43.68px;

  --tracking-display: -1.05px;

  --text-large-heading: 34px;

  --leading-large-heading: 37.4px;

  --tracking-large-heading: -0.85px;

  --text-heading: 26px;

  --leading-heading: 29.9px;

  --tracking-heading: -0.26px;

  --text-subheading: 18px;

  --leading-subheading: 25.2px;

  --text-body: 16px;

  --leading-body: 24px;

  --text-body-small: 14px;

  --leading-body-small: 21px;

  --text-monospace: 10px;

  --leading-monospace: 15px;

  --tracking-monospace: 0.5px;

  /* Spacing */

  --spacing-element-gap: 2px;

  --spacing-measured: -1px;

  --spacing-navigation: 4px;

  --spacing-measured-2: 40px;

  --spacing-element-gap-2: 8px;

  --spacing-element-gap-3: 24px;

  --spacing-element-gap-4: 12px;

  /* Container */

  --container-max-width: 100%;

  --container-max-width-2: 1280px;

  --container-max-width-3: 460px;

  --container-max-width-4: 316px;

  --container-max-width-5: 512px;

  /* Radius */

  --radius-buttons: 8px;

  --radius-navigation: 0px;

  --radius-navigation-2: 8px;

}

\`\`\`

\## Coverage & Important Limitations

Measurements are observed; semantic classifications are inferred from measured usage. Missing evidence is reported as unknown rather than estimated.

\- Only selected viewport sizes are measured; intermediate widths and interaction states are not verified.

\- Computed font-family is a stack; selected glyph font is not verified.

\- Pseudo-elements, third-party overlays and glyph-level font selection are not verified.

\- Only the sampled portion of the DOM was measured; content beyond the sampling limit may contain styles this document does not describe.

\- Theme capture sets only the browser prefers-color-scheme preference. Site theme controls, cookies and stored preferences are not changed; a requested scheme does not prove site support.

\- Conflicting CTA radius measurements: capture 1: 1440x900, auto: 8px, 3.35544e+07px. No shared button radius rule is established for this capture.

\- Load status of 3 declared font resources was not verified, so the font actually used for glyphs is not confirmed.

\- 1 observed component class measured more distinct treatments than the document lists, so the remaining treatments are omitted rather than summarised.

\- 11 measured colour values use a modern colour space the parser cannot reduce to sRGB (lab(3.6999 0 0), lab(100 0 0), lab(100 0 0 / 0.7)); they are omitted from tokens rather than guessed.

\- Theme could not be established from the measured canvas background, so it is reported as unknown rather than estimated.

**Coverage:** 250 visible elements sampled from 11 colour observations (4 distinct values), 7 type styles, 180 spacing and 28 radius observations, 9 shadow observations.

Document model version 2. Captured 2026-12-23T11:40:28.937Z.