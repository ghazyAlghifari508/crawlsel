import { useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  BILLING_PAGE_SIZE,
  type BillingPageRequest,
  type BillingPageResult,
} from "~/features/billing/pagination";

export function useBillingPage<T>(
  initial: BillingPageResult<T>,
  load: (request: { data: BillingPageRequest }) => Promise<BillingPageResult<T>>,
) {
  const router = useRouter();
  const [source, setSource] = useState(initial);
  const [result, setResult] = useState(initial);
  const [pending, setPending] = useState(false);
  const requestId = useRef(0);
  const requestedPage = useRef(1);
  if (source !== initial) {
    setSource(initial);
    setResult(initial);
    setPending(false);
    requestId.current += 1;
    requestedPage.current = 1;
  }

  async function goTo(page: number) {
    const id = ++requestId.current;
    requestedPage.current = page;
    setPending(true);
    try {
      const next = await load({ data: { page, pageSize: BILLING_PAGE_SIZE } });
      if (requestId.current !== id) return;
      setResult(next);
      if (next.kind === "unauthenticated") await router.invalidate();
    } catch {
      if (requestId.current === id) setResult({ kind: "error" });
    } finally {
      if (requestId.current === id) setPending(false);
    }
  }

  return { result, pending, goTo, retry: () => goTo(requestedPage.current) };
}
