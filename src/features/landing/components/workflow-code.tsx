import { HTML_SOURCE_TOKEN_CLASS, type HtmlSourceRow } from "~/features/scrape/utils/html-source";

interface WorkflowCodeProps {
  rows: readonly HtmlSourceRow[];
  highlight?: readonly [number, number];
}

/** Readable, syntax-restrained HTML lines shared by both comparison sides. */
export function WorkflowCode({ rows, highlight }: WorkflowCodeProps) {
  return (
    <div className="workflow-code__body">
      {rows.map((row) => {
        const active =
          highlight !== undefined &&
          row.lineNumber >= highlight[0] &&
          row.lineNumber <= highlight[1];
        return (
          <div
            key={row.lineNumber}
            className={`workflow-code__line${active ? " workflow-code__line--active" : ""}`}
          >
            <span className="workflow-code__number" aria-hidden="true">
              {row.lineNumber}
            </span>
            <span className="workflow-code__text">
              {row.tokens.length === 0
                ? "\u00a0"
                : row.tokens.map((token, index) => {
                    const className = HTML_SOURCE_TOKEN_CLASS[token.kind];
                    return (
                      <span
                        // biome-ignore lint/suspicious/noArrayIndexKey: token order is stable for this static excerpt.
                        key={index}
                        className={className ?? undefined}
                      >
                        {token.text}
                      </span>
                    );
                  })}
            </span>
          </div>
        );
      })}
    </div>
  );
}
