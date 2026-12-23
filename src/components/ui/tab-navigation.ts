/**
 * Resolves the tab an arrow/Home/End key should move to. Shared by every tab
 * list so keyboard behavior stays identical across the product.
 */
export function nextTabTarget<T>(key: string, order: readonly T[], current: T): T | undefined {
  if (order.length === 0) return undefined;
  const index = Math.max(order.indexOf(current), 0);
  if (key === "ArrowRight" || key === "ArrowDown") return order[(index + 1) % order.length];
  if (key === "ArrowLeft" || key === "ArrowUp") {
    return order[(index - 1 + order.length) % order.length];
  }
  if (key === "Home") return order[0];
  if (key === "End") return order[order.length - 1];
  return undefined;
}
