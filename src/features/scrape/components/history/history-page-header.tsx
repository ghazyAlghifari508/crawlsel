import { copy } from "~/config/copy";

export function HistoryPageHeader() {
  return (
    <header className="history-page__head">
      <h1 className="history-page__title">{copy.history.heading}</h1>
      <p className="history-page__lead">{copy.history.lead}</p>
    </header>
  );
}
