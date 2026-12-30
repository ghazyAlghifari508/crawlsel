import { useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import type { BillingPageRequest, BillingPageResult } from "~/features/billing/pagination";

export function useBillingPage<T, TRequest extends BillingPageRequest>(
  initial: BillingPageResult<T>,
  load: (request: { data: TRequest }) => Promise<BillingPageResult<T>>,
  buildRequest: (page: number) => TRequest,
) {
  const router = useRouter();
  const [source, setSource] = useState(initial);
  const [result, setResult] = useState(initial);
  const [pending, setPending] = useState(false);
  const requestId = useRef(0);
  const lastRequest = useRef<TRequest>(buildRequest(1));

  if (source !== initial) {
    setSource(initial);
    setResult(initial);
    setPending(false);
    requestId.current += 1;
    lastRequest.current = buildRequest(1);
  }

  async function request(nextRequest: TRequest) {
    const id = ++requestId.current;
    lastRequest.current = nextRequest;
    setPending(true);
    try {
      const next = await load({ data: nextRequest });
      if (requestId.current !== id) return;
      setResult(next);
      if (next.kind === "unauthenticated") await router.invalidate();
    } catch {
      if (requestId.current === id) setResult({ kind: "error" });
    } finally {
      if (requestId.current === id) setPending(false);
    }
  }

  function goTo(page: number) {
    return request(buildRequest(page));
  }

  return {
    result,
    pending,
    goTo,
    request,
    retry: () => request(lastRequest.current),
  };
}
