import { Link, useRouter } from "@tanstack/react-router";
import { type FormEvent, useRef, useState } from "react";
import { EmptyState, EmptyStateDescription } from "~/components/ui/empty-state";
import type { AdminUserDetailData } from "~/features/admin/types";
import { formatIdr } from "~/features/billing/catalog";
import { Notice } from "~/features/scrape/components/shared/notice";

export function AdminUserDetailView({ data }: { data: AdminUserDetailData }) {
  const router = useRouter();
  const [deltaInput, setDeltaInput] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const idemKeyRef = useRef<{ payload: string; key: string } | null>(null);

  async function handleAdjustment(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;

    const delta = Number(deltaInput.trim());
    if (!Number.isInteger(delta) || delta === 0) {
      setFeedback({ tone: "error", text: "Enter a non-zero integer credit adjustment." });
      return;
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 4) {
      setFeedback({ tone: "error", text: "Enter an audit reason (at least 4 characters)." });
      return;
    }

    const payloadKey = `${data.user.id}:${delta}:${cleanReason}`;
    if (idemKeyRef.current?.payload !== payloadKey) {
      idemKeyRef.current = { payload: payloadKey, key: crypto.randomUUID() };
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(data.user.id)}/credits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          delta,
          reason: cleanReason,
          idempotencyKey: idemKeyRef.current.key,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        applied?: boolean;
        period?: { availableCredits: number };
      } | null;

      if (!response.ok) {
        setFeedback({
          tone: "error",
          text: body?.error ?? `Adjustment rejected (HTTP ${response.status}).`,
        });
        return;
      }

      setFeedback({
        tone: "info",
        text: body?.applied
          ? `Credit adjustment recorded. New available balance: ${body.period?.availableCredits.toLocaleString("en-US") ?? "updated"}.`
          : "Credit adjustment already applied for this submission.",
      });
      setDeltaInput("");
      setReason("");
      idemKeyRef.current = null;
      await router.invalidate();
    } catch {
      setFeedback({ tone: "error", text: "Network error while submitting credit adjustment." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="billing-section admin-section">
      <div className="detail__toolbar admin-detail-toolbar">
        <Link to="/admin/users" className="button-ghost">
          Back to users
        </Link>
      </div>

      <section className="billing-card">
        <div className="pricing-card__head">
          <div>
            <h2 className="billing-card__title">{data.user.email}</h2>
            <p className="pricing-card__summary">
              {data.user.name} · Joined {new Date(data.user.createdAt).toLocaleDateString()}
            </p>
          </div>
          <span className="status-pill status-pill--positive">
            {data.activePeriod.planName} active
          </span>
        </div>

        <dl className="account-details admin-details">
          <div className="account-details__row">
            <dt className="account-details__label">Active credit balance</dt>
            <dd className="account-details__value">
              {data.activePeriod.availableCredits} available · {data.activePeriod.consumedCredits}{" "}
              used · {data.activePeriod.reservedCredits} reserved (adjusted:{" "}
              {data.activePeriod.adjustedCredits})
            </dd>
          </div>
          <div className="account-details__row">
            <dt className="account-details__label">Scheduled next period</dt>
            <dd className="account-details__value">
              {data.scheduledPeriod
                ? `${data.scheduledPeriod.planName} starting ${data.scheduledPeriod.periodStart}`
                : "None"}
            </dd>
          </div>
        </dl>
      </section>

      <section className="billing-card" aria-labelledby="admin-adjust-credits">
        <h2 id="admin-adjust-credits" className="billing-card__title">
          Manual Credit Adjustment
        </h2>
        <p className="pricing-card__summary">
          Requires an explicit reason and prevents reducing balance below zero or active
          reservations.
        </p>

        {feedback ? (
          <div className="admin-feedback">
            <Notice tone={feedback.tone}>{feedback.text}</Notice>
          </div>
        ) : null}

        <form onSubmit={(e) => void handleAdjustment(e)} className="admin-form">
          <label className="field-group">
            <span className="field-label">Credit delta (positive or negative integer)</span>
            <input
              type="number"
              className="field"
              value={deltaInput}
              placeholder="e.g. 50 or -10"
              onChange={(e) => setDeltaInput(e.currentTarget.value)}
              required
            />
          </label>
          <label className="field-group">
            <span className="field-label">Audit reason</span>
            <input
              type="text"
              className="field"
              value={reason}
              placeholder="Compensation for incident #..."
              minLength={4}
              maxLength={240}
              onChange={(e) => setReason(e.currentTarget.value)}
              required
            />
          </label>
          <div>
            <button type="submit" className="button-primary" disabled={submitting}>
              {submitting ? "Applying adjustment…" : "Apply credit adjustment"}
            </button>
          </div>
        </form>
      </section>

      <section>
        <h2 className="type-heading-sm admin-section__title">
          Payment orders ({data.orders.length})
        </h2>
        {data.orders.length === 0 ? (
          <EmptyState variant="compact">
            <EmptyStateDescription>No payment orders recorded for this user.</EmptyStateDescription>
          </EmptyState>
        ) : (
          <div className="billing-table-wrap">
            <table className="billing-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Plan &amp; Kind</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {data.orders.map((ord) => (
                  <tr key={ord.id}>
                    <td>
                      <code>{ord.orderId}</code>
                    </td>
                    <td>
                      {ord.targetPlan.toUpperCase()} ({ord.purchaseKind})
                    </td>
                    <td>{formatIdr(ord.amountIdr)}</td>
                    <td>{ord.status}</td>
                    <td>{ord.createdAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="type-heading-sm admin-section__title">
          Recent credit ledger &amp; audit trail
        </h2>
        {data.ledger.length === 0 ? (
          <EmptyState variant="compact">
            <EmptyStateDescription>No credit entries recorded.</EmptyStateDescription>
          </EmptyState>
        ) : (
          <div className="billing-table-wrap">
            <table className="billing-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Delta</th>
                  <th>Reason</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {data.ledger.map((item) => (
                  <tr key={item.id}>
                    <td>{item.entryType}</td>
                    <td>
                      {item.entryType === "consumption"
                        ? `${item.consumedDelta} used`
                        : `${item.availableDelta >= 0 ? "+" : ""}${item.availableDelta}`}
                    </td>
                    <td>{item.reason}</td>
                    <td>{item.createdAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
