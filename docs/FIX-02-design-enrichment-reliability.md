# FIX-02 — DESIGN.md AI Enrichment & Generation Reliability

Date: 2026-12-28

## A. Implementation status

**COMPLETE** for the FIX-02 scope. The configured model produces enriched,
validated DESIGN.md documents: all four distinct previously failing captures,
one end-to-end "Retry AI analysis" through the real service, and one live
two-capture job. Not verified: the panel in a real browser (component tests
only), and any non-Codex model (see H and K).

## B. Confirmed root causes

All five stored DESIGN.md records on this machine had failed with
`aiEnrichmentCause=unknown_value`. 9Router usage history shows one complete
response per job (1.3k–1.7k output tokens, no truncation). Replaying three of
the stored captures through the pre-fix code reproduced the rejections; every
schema check passed and every rejection was a validator false positive.

`unknown_value` was not a model enum, a sentinel or a schema mismatch. It was
the issue code `unknown-value` from `synthesis-values.ts`, mapped to a cause in
`parseSynthesisResponse`.

| # | File / function | Boundary | Evidence | Previous → corrected |
| --- | --- | --- | --- | --- |
| 1 | `synthesis-values.ts` `validateSynthesisValues` (`FAMILY_CONTEXT`) | Evidence validation | Stored: "Prose cites font family stacks". Replay: "font family is a stack", "font family actually used", "font family s and load status…" (from "typefaces and load status") | Any word after `font`/`typeface`/`font-family` was a family name → names are read only from explicit positions (declaration, quoted, proper name before "font"/"typeface", "set … in X") |
| 2 | same, `measuredLengths` | Evidence validation | Stored: "Prose cites measurement 1440px" (×2). Replay: 64px, 94px, 1252px | Vocabulary omitted viewport and component sizes that the payload sent → vocabulary is read back from the exact payload |
| 3 | `generate.ts` `synthesizeModelWithRetry` | Retry | One request per failed job | A rejection was never retried → one repair request with the validation feedback |
| 4 | `md-render-overview.ts`, `design-md-panel.tsx` | Rendering / UI | Stored documents contain the validator sentence | Validator text in DESIGN.md and the panel → concise status; diagnostics in logs and metadata |
| 5 | `lib/ai/client.ts` `completeAiChat` (`provider.chat`) | Provider request | Live probe: `response_format` and forced `tool_choice` ignored on Chat Completions | No native schema enforcement → Responses API. Not the cause of the observed rejections |
| 6 | `synthesis-claims.ts` | Evidence validation | Live: "12px padding" rejected while `0px 12px` was measured | Full shorthand string comparison → a scoped claim may name one side; "all/every" still needs the single value |
| 7 | `synthesis-claims.ts` | Evidence validation | Code inspection + test | "Hover states were not measured" was rejected as a hover claim → negated statements pass |
| 8 | `md-render.ts` `documentLimitations` | Rendering | Live two-capture document | AI limitations present in all captures lost their label and read as measurements → grouped separately |
| 9 | `services/capture/evidence.ts` | Measurement | Stored evidence: 80–90 % duplicated custom properties (3–39 distinct bags over 250 elements) | All variables on every element → only those naming a painted colour |
| 10 | `synthesis-contract.ts` `buildSynthesisInstruction` | Prompt/schema mismatch | Live `free-model`: description > 400 characters | Limits existed only in the schema → stated in the instruction |
| 11 | `synthesis-contract.ts` | Dead output | `synthesisToRenderOptions` never mapped `dos`/`donts` | Generated, validated (could reject everything) and discarded → removed, as were `theme` (echo only) and `imageryNotes` (no imagery is measured) |

Latent defects fixed from code inspection, not reproduced:

- Captures were synthesized sequentially under one 120 s budget. At the measured
  20–34 s per call, four captures can exceed it. They now run concurrently.
- AI prose was interpolated unescaped; a `## …` line would fail
  `validateDesignMd` and fail the whole job. Prose is now one line without a
  leading block marker, and an invalid enriched document falls back to the
  measurement-only one (`invalid_document`).
- A failed document write during retry left the lease held for three minutes.

Reported symptom mapping: "AI enrichment unavailable / measurement-only" was the
result of causes 1–3. "Font family stacks, which was not measured" was cause 1.
Font stacks were always collected and sent. **Retry AI enrichment** ran the same
validator, so it failed the same way and consumed one of two attempts.

## C. Open-source research

Cloned `--depth 1` into a temporary directory outside the repository and deleted
afterwards. No source was copied.

Licenses: Vercel AI SDK Apache-2.0; 9Router MIT; Zod MIT; Playwright
Apache-2.0; DevTools frontend BSD-3-Clause; Style Dictionary Apache-2.0;
Firecrawl AGPL-3.0 (technique only; copying would impose source disclosure).

| Repository | Commit/version | Source file | Function/class | Technique | Crawlsel adaptation |
| --- | --- | --- | --- | --- | --- |
| [vercel/ai](https://github.com/vercel/ai) | `3c98985d` (`ai@7.0.37`, `@ai-sdk/openai@4.0.20`, as installed) | `packages/ai/src/generate-text/output.ts` | `object` | JSON Schema response format; parse then validate, `NoObjectGeneratedError` | `Output.object` for the constraint; own parse for fences and repair |
| | | `packages/openai/src/responses/openai-responses-language-model.ts` | request builder | `text.format` json_schema, strict by default; `providerOptions.instructions` | `provider.responses` + `instructions` |
| | | `packages/openai/src/responses/map-openai-responses-finish-reason.ts` | `mapOpenAIResponseFinishReason` | `max_output_tokens` → `length` | Truncation check unchanged |
| | | `packages/openai/src/openai-stream-error.ts` | `createOpenAIStreamError` | SSE error frames become `APICallError` with status | Classify stream errors by status |
| | | `packages/provider/src/errors/api-call-error.ts` | `APICallError` | Retryable: 408, 409, 429, 5xx | Bounded retry only for transient failures |
| | | `packages/provider-utils/src/schema.ts` | `zod4Schema` | `z.toJSONSchema` (`io: "input"`) + `additionalProperties: false` | Wire schema and validation schema are one |
| | | `packages/openai-compatible/src/chat/openai-compatible-chat-language-model.ts` | `supportsStructuredOutputs` | Defaults to `json_object` unless declared | Confirms capability varies; provider not switched |
| [9Router](https://github.com/decolua/9router) | `e6214d74` (`v0.6.5`, as installed) | `open-sse/translator/request/openai-responses.js` | `openaiToOpenAIResponsesRequest` | Chat → Responses maps neither `response_format` nor `tool_choice` | Use the Responses endpoint |
| | | same | `openaiResponsesToOpenAIRequest` | Responses → Chat does not translate `text` | Non-Codex upstreams are unenforced; validate locally |
| | | `open-sse/executors/codex.js` | `transformRequest`, `RESPONSES_API_ALLOWLIST` | Strips `temperature` and token limits, keeps `text`; injects a coding-agent prompt when `instructions` is empty | Always send `instructions` |
| | | `open-sse/executors/default.js` | `applyJsonSchemaFallback` | `json_schema` → `json_object` for some chat providers | Prompt states the contract too |
| | | `open-sse/providers/registry/codex.js`, `providers/capabilities.js` | model entry | `gpt-6-luna`: Responses Lite, 272k context, 128k output | Context is sufficient |
| [Zod](https://github.com/colinhacks/zod) | `b500a2ee` (`4.6.7`) | `packages/zod/src/v4/core/json-schema-processors.ts` | `pipeProcessor`, `transformProcessor` | `z.preprocess` emits the inner schema; bare transforms are unrepresentable | Keep tolerant preprocessors; output verified all-required and strict |
| [Playwright](https://github.com/microsoft/playwright) | `e3950d9c` (`v1.62.0`) | `packages/playwright-core/src/server/javascript.ts` | `normalizeEvaluationExpression` | Functions are serialized as source | Collector stays self-contained; colour matching runs in Node |
| | | `server/page.ts` | `emulateMedia` | Colour-scheme emulation | Capture plan unchanged |
| | | `server/screenshotter.ts` | screenshot preparation | Awaits `document.fonts.ready` | No change: design capture already waits for bounded `networkidle`; no font race reproduced |
| [DevTools frontend](https://github.com/ChromeDevTools/devtools-frontend) | `b7ea0001` | `front_end/core/sdk/CSSModel.ts` | `getPlatformFonts` (`CSS.getPlatformFontsForNode`) | Actual rendered fonts via CDP | Not adopted (unverified on Browser Run); limitation stays |
| | | `front_end/panels/css_overview/CSSOverviewModel.ts` | `getNodeStyleStats` | Borders counted only when painted; fonts grouped by size/weight/line height | Border tokens require visible style and width |
| [Style Dictionary](https://github.com/style-dictionary/style-dictionary) | `539ed7f8` (`v5.8.1`) | `types/DesignToken.ts`, `lib/common/transforms.js` | `DesignToken`; border/typography/shadow shorthand transforms | Composite typed tokens | Border (width/style/colour) and text-style fields; no dependency |
| [Firecrawl](https://github.com/firecrawl/firecrawl) | `dc892313` | `apps/api/src/scraper/scrapeURL/transformers/llmExtract.ts` | `isTruncatedJson`, `repairText` | Do not repair truncated JSON; repair with error feedback | One repair with validation feedback; truncation retries the original request |
| | | `…/transformers/jsonGroundingPrompt.ts` | `JSON_GROUNDING_SYSTEM_PROMPT` | Empty value when unstated, no placeholders | "null or missing means not measured" rule |
| | | `…/transformers/promptInjectionGuard.ts` | `performPromptInjectionGuard` | Separate LLM guard | Not adopted (extra call); untrusted-data rule, minimal payload, local validation |

## D. AI architecture decision

Live probes against the configured endpoint (model `crawlsel` → `cx/gpt-6-luna`):

| Strategy | Result through 9Router |
| --- | --- |
| Chat Completions `response_format: json_schema` | Ignored (answered in prose) |
| Chat Completions forced `tool_choice` | Ignored |
| Responses `text.format: json_schema` | **Enforced**, including length and array limits |
| Responses forced `tool_choice` | Honoured |
| Responses, system message vs `instructions` field | 2,501 vs 22 input tokens: the empty field triggers an injected Codex agent prompt |

| Approach | Decision |
| --- | --- |
| A native structured output | **Selected** where enforced (Responses API) |
| B tool output | Rejected: no gain over A on Responses, unreliable on Chat |
| C prompted JSON + strict local validation | **Kept as the safety layer** for every provider |
| D deterministic document + AI interpretation | Already the architecture; tightened so the AI only interprets |

One request shape serves all models; no capability detection or second code
path. The model stays environment-configured and was not changed.

## E. Measurement improvements

- **Artifact size:** custom properties are stored only when they name a painted
  colour. Applied to the five stored records, evidence drops 74–90 % and the
  built model is byte-identical.
- **New tokens:** painted top borders (`borders`), and `fontStyle` /
  `textTransform` on typography entries (collected before, but dropped by
  normalization). DESIGN.md gains a Borders table and a Transform column.
- **Typography:** computed stack, requested first family, declared-face load
  status and inferred role stay separate; the rendered glyph font remains an
  explicit limitation.
- **Unknown values:** `baseUnit: null` in the payload, `confidence: "unknown"`,
  or an absent entry; the document says "not measured"; the instruction forbids
  filling gaps.
- **Provenance:** unchanged (frequency, roles, selectors, captures, confidence).
- **Not measured:** SVG fill/stroke, non-top borders, opacity values, flex
  alignment, interaction states, pseudo-elements, card/dialog roles.

## F. AI generation improvements

- **Prompt:** interpretation only; captured strings are untrusted data; no
  derived numbers; font-stack wording; length and count limits generated from
  the schema constants. Sent as the Responses `instructions` field.
- **Payload:** no selectors, raw property bags or boilerplate; lengths carry
  units. 18–24k characters, previously 44–55k.
- **Schema:** `essence`, `overview`, `identityNarrative`, `componentPatterns`,
  `layoutPrinciples`, `implementationGuidance`, `limitations`.
- **Validation:** structural (Zod, strict) then semantic (citations within the
  payload arrays; colour and length literals and named families against the
  payload vocabulary; scope, appearance and component claims).
- **Retry and repair:** at most 2 attempts per capture (unchanged). Rejected
  reply → one repair with up to 10 issues. Truncated/empty → same request.
  429/5xx/network → one delayed retry (`Retry-After` capped at 10 s).
  Authentication, unsupported output, non-retryable 4xx, timeout → no retry.
- **All or nothing:** if any capture fails, no AI text is rendered.
- **Deterministic responsibilities:** all tables, tokens, components, rules,
  CSS/Tailwind and coverage notes. Combined documents now also render the AI
  component patterns they previously discarded.
- **Diagnostics** (`design synthesis attempt` log): scrape ID, model, adapter,
  output strategy, attempt, repair flag, duration, finish reason, usage,
  classification, issue paths, HTTP status. No keys, headers, evidence or
  response bodies. `usage` avoids token-named keys, which the logger redacts.

## G. Before and after

| Capability | Previous | New | Evidence |
| --- | --- | --- | --- |
| Enrichment of stored captures | 0 of 5 applied | 4 of 4 distinct captures applied, first attempt | Live replay |
| Input tokens per capture | 13.1k–17.4k | 5.7k–8.3k | 9Router usage |
| Latency per capture | 23–34 s | 19–24 s | Live replay |
| Retry from stored evidence | Failed identically | Document version 2, `applied` | Live, test database |
| Multi-capture | Sequential, AI patterns dropped | Concurrent, patterns rendered | Live job |
| Stored evidence | 1.0–2.5 MB | 0.23–0.27 MB | Offline on stored records |
| Failure copy | Validator sentence | "Design measurements are available. AI analysis couldn't be completed." | Component test |

## H. Live provider verification

| Model | Output strategy | Schema | Evidence | Final document | Status |
| --- | --- | --- | --- | --- | --- |
| `crawlsel` (`cx/gpt-6-luna`) | Responses `json_schema` | Pass | Pass | Enriched (4 stored captures + 1 retry) | Verified |
| `crawlsel`, live `https://wonder.design/`, desktop + mobile | same | Pass | Capture 2 rejected once, repaired | Enriched | Verified |
| `crawlsel`, hostile strings in title and `font-family` | same | Pass | Pass | Enriched; strings appear only as measured data | Verified |
| `free-model` combo, before the prompt fix | Responses; schema dropped upstream | Failed once on length | Failed after repair (computed percentages) | Measurement-only | **Not verified** |
| `free-model` combo, one run before and one after the prompt fix | same | — | — | No events for 45 s (stall timeout) | **Not verified** |

The live job used local Chromium; no Browser Run quota was consumed.

## I. Retry verification

A failed stored record was copied into the test database and retried with the
real model.

| Check | Result |
| --- | --- |
| Reuses stored evidence | Yes; the retry service has no capture dependency |
| Browser session | None |
| History | Same scrape row; new document version 2, version 1 kept |
| Credits | 0 credit operations (policy unchanged: retry is free, 2 attempts) |
| Correct document | Detail read returns version 2, `applied`, cause cleared |
| Repeat call | `replay`, no AI request |
| Another user | `INVALID_REQUEST` |
| Concurrent duplicates | Lease and token; integration test |
| Failed retry / failed write | Previous document kept, claim released; integration tests |

## J. Performance and resource impact

| Metric | Value |
| --- | --- |
| Input tokens | 5.5k–8.3k per capture; 7.4k on the one repair |
| Output tokens | 1.0k–1.2k per capture |
| Requests | 1 per capture; at most 2 |
| Latency | 16–24 s per capture; live two-capture job 69 s total |
| Retries observed | 1 repair in 9 `crawlsel` syntheses that had log output after the fix |
| Evidence size | ~230–270 KB per capture |
| Browser sessions | Design job unchanged; retry 0 |
| Worker memory, concurrency | Unmeasured; worker concurrency unchanged |

## K. Remaining limitations

- Only Codex-backed models enforce the schema through 9Router. Other upstreams
  rely on the prompt contract; a strict upstream that rejects the `text` field
  would report `unsupported_output` or `provider`.
- Value validation checks literals, explicit family mentions and a few claim
  shapes. It is not a proof against every qualitative overstatement.
- The rendered glyph font is not verified.
- Codex ignores `temperature` and output token limits; the response size cap is
  the bound.
- Chromium reports CSS "infinite" radius as `3.35544e+07px`; it is kept as
  measured. UI-23 should present it as fully rounded.
- Legacy records: old documents still contain the old failure sentence
  (versions are immutable); a successful retry adds a clean version. Old
  evidence is not rewritten. The one local record that had spent a retry attempt
  on a false positive was reset to 0 attempts on request (development database
  only; no code or migration).
- `aiEnrichmentDetail` is still part of the owner's detail payload as a
  diagnostic; the UI no longer renders it.

## L. Repository changes

Created: `services/design/synthesis-run.ts`,
`services/design/enrichment-claim.ts`, this report.
Modified: AI client; design synthesis, generation, handler, retry, model and
renderer modules; capture evidence; enrichment route; result panel and copy;
related tests. Deleted files: none. Dependencies added or removed: none. No
migration.

Commits:

- `0860afd` `fix(extraction): store only painted colour variables in design evidence`
- `432a018` `feat(design): expose border and text-style tokens in the design model`
- `d66b740` `fix(design): keep per-capture and AI limitations correctly labelled`
- `58f93c4` `fix(design): ground AI enrichment validation and use native structured output`
- `9c6e7bc` `fix(design): log retry outcomes and release claims on persistence failure`
- `7d61133` `fix(design): replace validator output with concise analysis status`
- final `docs(design): report enrichment reliability` (this file)

Each code commit passes `tsc --noEmit` on its own.

### Verification

| Command | Result |
| --- | --- |
| `tsc --noEmit` | Pass |
| `biome check` on touched directories | Pass; repository-wide counts equal the pre-change baseline (122 errors elsewhere) |
| `knip` | Identical to the pre-change baseline |
| `vitest run` | 595 of 598 passed. One was an assertion of the old evidence contract, updated and passing. Two remain, below |
| `bun run build` | Pass; no AI environment names in `dist/client` |

Remaining failures:

- `images/handler.recovery` "releases the browser lease…" fails identically on
  the untouched baseline.
- `read/history-lifecycle` passes 5/5 alone. In the full run it claims the job
  that the failing images test leaves behind in the shared test database.
  Residue from this session's runs was removed; older rows were left.

## M. UI-23 handoff

**Document:** `detail.document.designMd` is the latest immutable version
(`version`, `modelVersion = 2`). Copy and Download use it whole; viewport/theme
selection only filters the preview.

**Token contract:** `DesignTokenModel` (`types/design-model.ts`, version 2), from
`buildDesignModel(evidence)`; on the client
`designModelFromEvidence(detail.metadata.visualEvidence, designMd)`, which
returns `null` for unverifiable archives. Never parse Markdown or AI prose for
values.

| Field | Content | Classification |
| --- | --- | --- |
| `colors` | value, role, roleClass, group, frequency, variableNames, rationale | Value measured; role inferred (`confidence`) |
| `typography` | role, stack, size, weight, line height, tracking, `fontStyle`, `textTransform`, frequency | Values measured; scale role inferred |
| `typefaces` | family, stack, weights, sizes, declaredFaces, loadedEvidence | `unknown` confidence when not loaded |
| `spacing`, `radii` | value, purpose, roles, frequency, `onScale` / `pill` | Value measured; purpose inferred |
| `borders` | width, style, color, roles, frequency | Measured, top side only |
| `elevation`, `surfaces` | value, roles, frequency | Measured |
| `observedComponents` | treatments with properties and characteristics | Measured; class from DOM role |
| `baseUnitPx` | spacing step | Derived; `NaN` when unavailable |
| `views`, `comparisons` | per-capture models, matched differences | Measured |
| `limitations`, `measurementProvenance` | gaps and sample counts | — |

**Enrichment status** (`detail.metadata`): `aiEnrichment` `applied` |
`unavailable` | absent; `aiEnrichmentCause` (`truncated`, `invalid_json`,
`schema`, `unknown_reference`, `unknown_value`, `unsupported_claim`,
`invalid_document`, `provider`, `authentication`, `rate_limited`,
`unsupported_output`, `timeout`, `cancelled`, `empty`, `unconfigured`);
`aiEnrichmentAttempts`; `aiEnrichmentState` + lease; `designDocumentVersion`.

**Retry action:** `POST /api/scrape/:id/enrich` →
`{ ok, status: "applied" | "unavailable" | "replay" | "in-progress", document }`
where `document` is `{ id, version, modelVersion, createdAt }` or `null`. Errors:
`INVALID_REQUEST`, `NO_ANALYZABLE_CONTENT`, `CAPTURE_FAILED`,
`RETRY_EXHAUSTED`, `STORAGE_FAILED`. Offer it only when `unavailable`, under 2
attempts and no active lease; refetch the detail afterwards.
