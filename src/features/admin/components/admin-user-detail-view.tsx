import { Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  loadAdminUserCreditLedgerPage,
  loadAdminUserPaymentsPage,
} from "~/features/admin/services/server-fn";
import type {
  AdminPage as AdminPageData,
  AdminPaymentOrder,
  AdminUserDetailData,
} from "~/features/admin/types";
import type { CreditLedgerItem } from "~/features/billing/types";
import { Notice } from "~/features/scrape/components/shared/notice";
import { AdminAvatar } from "./admin-avatar";
import { AdminCreditDialog, type PendingCreditAdjustment } from "./admin-credit-dialog";
import { formatShortUtcDate } from "./admin-format";
import { AdminPage } from "./admin-page";
import { ADMIN_PAGE_SIZE } from "./admin-shell-context";
import { AdminEntitlementPanel } from "./admin-user-detail-panels";
import {
  AdminUserAuditSection,
  AdminUserCreditLedgerSection,
  AdminUserOrdersSection,
} from "./admin-user-detail-tables";

export function AdminUserDetailView({ data }: { data: AdminUserDetailData }) {
  const router = useRouter();
  const [adjustmentType, setAdjustmentType] = useState<"add" | "deduct">("add");
  const [amountInput, setAmountInput] = useState("");
  const [reason, setReason] = useState("");
  const [pendingDialog, setPendingDialog] = useState<PendingCreditAdjustment | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const submittingRef = useRef(false);
  const idemKeyRef = useRef<{ payload: string; key: string } | null>(null);

  const [ledgerPage, setLedgerPage] = useState<AdminPageData<CreditLedgerItem>>(data.ledgerPage);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const ledgerReqRef = useRef(0);

  const [ordersPage, setOrdersPage] = useState<AdminPageData<AdminPaymentOrder>>(data.ordersPage);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const ordersReqRef = useRef(0);

  useEffect(() => {
    setLedgerPage(data.ledgerPage);
    setOrdersPage(data.ordersPage);
  }, [data.ledgerPage, data.ordersPage]);

  function handleReviewSubmit(event: FormEvent) {
    event.preventDefault();
    if (submittingRef.current) return;

    const amount = Number(amountInput.trim());
    if (!Number.isInteger(amount) || amount <= 0 || amount > 100_000) {
      setFeedback({ tone: "error", text: "Enter a whole number amount between 1 and 100,000." });
      return;
    }
    const delta = adjustmentType === "add" ? amount : -amount;
    if (data.activePeriod.availableCredits + delta < 0) {
      setFeedback({
        tone: "error",
        text: `Deduction exceeds available credits (maximum deduction is ${data.activePeriod.availableCredits.toLocaleString("en-US")}).`,
      });
      return;
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 4) {
      setFeedback({ tone: "error", text: "Enter an audit reason (at least 4 characters)." });
      return;
    }
    setFeedback(null);
    setPendingDialog({ type: adjustmentType, amount, delta, reason: cleanReason });
  }

  async function confirmAdjustment() {
    if (!pendingDialog || submittingRef.current) return;
    const { delta, reason: cleanReason } = pendingDialog;

    const payloadKey = `${data.user.id}:${delta}:${cleanReason}`;
    if (idemKeyRef.current?.payload !== payloadKey) {
      idemKeyRef.current = { payload: payloadKey, key: crypto.randomUUID() };
    }

    submittingRef.current = true;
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
        setPendingDialog(null);
        setFeedback({
          tone: "error",
          text: body?.error ?? `Adjustment rejected (HTTP ${response.status}).`,
        });
        return;
      }

      setPendingDialog(null);
      setFeedback({
        tone: "info",
        text: body?.applied
          ? `Credit adjustment recorded. New available balance: ${body.period?.availableCredits.toLocaleString("en-US") ?? "updated"}.`
          : "Credit adjustment already applied for this submission.",
      });
      setAmountInput("");
      setReason("");
      idemKeyRef.current = null;
      await router.invalidate();
    } catch {
      setPendingDialog(null);
      setFeedback({ tone: "error", text: "Network error while submitting credit adjustment." });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function goToLedgerPage(page: number) {
    const reqId = ++ledgerReqRef.current;
    setLedgerLoading(true);
    setLedgerError(null);
    try {
      const next = await loadAdminUserCreditLedgerPage({
        data: { userId: data.user.id, page, pageSize: ADMIN_PAGE_SIZE },
      });
      if (ledgerReqRef.current === reqId) setLedgerPage(next);
    } catch {
      if (ledgerReqRef.current === reqId) {
        setLedgerError("Could not load this credit ledger page. Try again.");
      }
    } finally {
      if (ledgerReqRef.current === reqId) setLedgerLoading(false);
    }
  }

  async function goToOrdersPage(page: number) {
    const reqId = ++ordersReqRef.current;
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const next = await loadAdminUserPaymentsPage({
        data: { userId: data.user.id, page, pageSize: ADMIN_PAGE_SIZE },
      });
      if (ordersReqRef.current === reqId) setOrdersPage(next);
    } catch {
      if (ordersReqRef.current === reqId) {
        setOrdersError("Could not load this payment orders page. Try again.");
      }
    } finally {
      if (ordersReqRef.current === reqId) setOrdersLoading(false);
    }
  }

  const displayName = data.user.name.trim() || data.user.email;

  return (
    <AdminPage>
      <div className="admin-detail-top">
        <Link to="/admin/users" className="admin-back-link">
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to users</span>
        </Link>

        <header className="admin-identity-header">
          <AdminAvatar
            name={data.user.name}
            email={data.user.email}
            image={data.user.image}
            size="lg"
          />
          <div className="admin-identity-header__copy">
            <h1 className="admin-page-header__title">{displayName}</h1>
            <p className="admin-page-header__meta">
              {data.user.email} · {data.user.emailVerified ? "Verified email" : "Unverified email"}{" "}
              · Joined {formatShortUtcDate(data.user.createdAt)}
            </p>
          </div>
        </header>
      </div>

      <AdminEntitlementPanel
        activePeriod={data.activePeriod}
        scheduledPeriod={data.scheduledPeriod}
      />

      <section className="admin-panel" aria-labelledby="admin-adjust-credits">
        <div className="admin-panel__head">
          <h2 id="admin-adjust-credits" className="admin-panel__title">
            Manual credit adjustment
          </h2>
        </div>

        {feedback ? (
          <div className="admin-panel__feedback">
            <Notice tone={feedback.tone}>{feedback.text}</Notice>
          </div>
        ) : null}

        <form onSubmit={handleReviewSubmit} className="admin-adjust-form">
          <div className="admin-adjust-form__row">
            <label className="field-group">
              <span className="field-label">Adjustment type</span>
              <select
                className="field"
                value={adjustmentType}
                onChange={(event) =>
                  setAdjustmentType(event.currentTarget.value === "deduct" ? "deduct" : "add")
                }
                disabled={submitting}
              >
                <option value="add">Add credits</option>
                <option value="deduct">Deduct credits</option>
              </select>
            </label>
            <label className="field-group">
              <span className="field-label">Amount</span>
              <input
                type="number"
                className="field admin-tabular"
                min={1}
                max={100000}
                step={1}
                value={amountInput}
                placeholder="e.g. 50"
                onChange={(event) => setAmountInput(event.currentTarget.value)}
                disabled={submitting}
                required
              />
            </label>
          </div>
          <label className="field-group">
            <span className="field-label">Audit reason</span>
            <input
              type="text"
              className="field"
              value={reason}
              placeholder="Support compensation or correction reason"
              minLength={4}
              maxLength={240}
              onChange={(event) => setReason(event.currentTarget.value)}
              disabled={submitting}
              required
            />
          </label>
          <div className="admin-adjust-form__actions">
            <button type="submit" className="button-primary" disabled={submitting}>
              {submitting ? "Applying adjustment…" : "Apply credit adjustment"}
            </button>
          </div>
        </form>
      </section>

      <AdminUserCreditLedgerSection
        page={ledgerPage}
        loading={ledgerLoading}
        error={ledgerError}
        onPageChange={(page) => void goToLedgerPage(page)}
      />

      <AdminUserOrdersSection
        page={ordersPage}
        loading={ordersLoading}
        error={ordersError}
        onPageChange={(page) => void goToOrdersPage(page)}
      />

      <AdminUserAuditSection logs={data.auditLogs} />

      <AdminCreditDialog
        pending={pendingDialog}
        targetName={displayName}
        targetEmail={data.user.email}
        currentAvailable={data.activePeriod.availableCredits}
        submitting={submitting}
        onCancel={() => {
          if (!submitting) setPendingDialog(null);
        }}
        onConfirm={() => void confirmAdjustment()}
      />
    </AdminPage>
  );
}
