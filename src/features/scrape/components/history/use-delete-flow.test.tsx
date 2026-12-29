// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "~/config/copy";
import {
  type DeleteBulkScrapeOutcome,
  type DeleteSingleScrapeOutcome,
  deleteScrapeItem,
  deleteScrapeItems,
} from "~/features/scrape/services/server/mutations";
import type { DeleteRequest } from "~/features/scrape/types/history";
import { useDeleteFlow } from "./use-delete-flow";

vi.mock("~/features/scrape/services/server/mutations", () => ({
  deleteScrapeItem: vi.fn(),
  deleteScrapeItems: vi.fn(),
}));

const singleRequest: DeleteRequest = { kind: "single", id: "s-1", label: "Example site" };
const singleOutcome: DeleteSingleScrapeOutcome = {
  kind: "deleted",
  deleted: true,
  cleanupPending: 0,
};
const bulkOutcome: DeleteBulkScrapeOutcome = {
  kind: "deleted",
  result: { deleted: 2, skipped: 0, deletedIds: ["s-1", "s-2"] },
  cleanupPending: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe("useDeleteFlow", () => {
  it("waits for confirmation and only mutates once on confirm", async () => {
    vi.mocked(deleteScrapeItem).mockResolvedValue(singleOutcome);
    const onUnauthenticated = vi.fn();
    const onDeleted = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useDeleteFlow({ onUnauthenticated, onDeleted }));

    act(() => result.current.requestDelete(singleRequest));
    expect(result.current.request).toEqual(singleRequest);
    expect(deleteScrapeItem).not.toHaveBeenCalled();

    act(() => result.current.cancelDelete());
    expect(result.current.request).toBeNull();
    expect(deleteScrapeItem).not.toHaveBeenCalled();

    act(() => result.current.requestDelete(singleRequest));
    await act(async () => {
      await result.current.confirmDelete();
    });

    expect(deleteScrapeItem).toHaveBeenCalledTimes(1);
    expect(deleteScrapeItem).toHaveBeenCalledWith({ data: "s-1" });
    expect(onDeleted).toHaveBeenCalledWith(singleRequest, {
      kind: "single",
      outcome: singleOutcome,
    });
    expect(result.current.request).toBeNull();
    expect(result.current.deleting).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("ignores repeated confirmation clicks while a deletion is in flight", async () => {
    let resolveOutcome: ((value: DeleteSingleScrapeOutcome) => void) | undefined;
    vi.mocked(deleteScrapeItem).mockReturnValue(
      new Promise<DeleteSingleScrapeOutcome>((resolve) => {
        resolveOutcome = resolve;
      }),
    );
    const onDeleted = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useDeleteFlow({ onUnauthenticated: vi.fn(), onDeleted }));

    act(() => result.current.requestDelete(singleRequest));
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.confirmDelete();
      void result.current.confirmDelete();
    });

    expect(deleteScrapeItem).toHaveBeenCalledTimes(1);
    expect(result.current.deleting).toBe(true);

    await act(async () => {
      resolveOutcome?.(singleOutcome);
      await first;
    });

    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(result.current.deleting).toBe(false);
  });

  it("handles unauthenticated single deletion without calling onDeleted", async () => {
    vi.mocked(deleteScrapeItem).mockResolvedValue({ kind: "unauthenticated" });
    const onUnauthenticated = vi.fn().mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    const { result } = renderHook(() => useDeleteFlow({ onUnauthenticated, onDeleted }));

    act(() => result.current.requestDelete(singleRequest));
    await act(async () => {
      await result.current.confirmDelete();
    });

    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(result.current.request).toBeNull();
  });

  it("exposes a failed mutation without removing the request outcome or calling onDeleted", async () => {
    vi.mocked(deleteScrapeItem).mockRejectedValue(new Error("network"));
    const onError = vi.fn();
    const onDeleted = vi.fn();
    const { result } = renderHook(() =>
      useDeleteFlow({ onUnauthenticated: vi.fn(), onDeleted, onError }),
    );

    act(() => result.current.requestDelete(singleRequest));
    await act(async () => {
      await result.current.confirmDelete();
    });

    expect(result.current.error).toBe(copy.history.deleteFailed);
    expect(onError).toHaveBeenCalledWith(copy.history.deleteFailed);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(result.current.deleting).toBe(false);
    expect(result.current.request).toBeNull();
  });

  it("surfaces a missing-outcome message returned by onDeleted", async () => {
    vi.mocked(deleteScrapeItem).mockResolvedValue({
      kind: "deleted",
      deleted: false,
      cleanupPending: 0,
    });
    const onDeleted = vi.fn().mockResolvedValue(copy.history.deleteOutcomeMissing);
    const { result } = renderHook(() => useDeleteFlow({ onUnauthenticated: vi.fn(), onDeleted }));

    act(() => result.current.requestDelete(singleRequest));
    await act(async () => {
      await result.current.confirmDelete();
    });

    expect(result.current.error).toBe(copy.history.deleteOutcomeMissing);
  });

  it("routes bulk requests through the existing bulk mutation", async () => {
    vi.mocked(deleteScrapeItems).mockResolvedValue(bulkOutcome);
    const onDeleted = vi.fn().mockResolvedValue(undefined);
    const bulkRequest: DeleteRequest = { kind: "bulk", count: 2, ids: ["s-1", "s-2"] };
    const { result } = renderHook(() => useDeleteFlow({ onUnauthenticated: vi.fn(), onDeleted }));

    act(() => result.current.requestDelete(bulkRequest));
    await act(async () => {
      await result.current.confirmDelete();
    });

    expect(deleteScrapeItems).toHaveBeenCalledWith({ data: { ids: ["s-1", "s-2"] } });
    expect(onDeleted).toHaveBeenCalledWith(bulkRequest, {
      kind: "bulk",
      outcome: bulkOutcome,
    });
  });
});
