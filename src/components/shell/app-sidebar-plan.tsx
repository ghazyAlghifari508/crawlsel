import { Link } from "@tanstack/react-router";
import { Coins } from "lucide-react";
import { useEffect, useState } from "react";
import { Popover } from "~/components/ui/knowns/popover";
import { copy } from "~/config/copy";
import { creditBalancePercent } from "~/features/billing/credit-balance";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import { SIDEBAR_ICON_SIZE } from "./sidebar-layout";

function planAction(billing: WorkspaceBillingSnapshot) {
  const { plan } = billing;
  if (!billing.planChangeAvailable)
    return { label: copy.shell.managePlan, to: "/billing" as const };
  if (plan === "free") {
    return { label: copy.shell.upgradePlan, to: "/pricing" as const };
  }
  if (plan === "pro") {
    return { label: copy.shell.upgradeToMax, to: "/pricing" as const };
  }
  return { label: copy.shell.managePlan, to: "/billing" as const };
}

function CreditMeter({ available, total }: { available: number; total: number }) {
  const percent = creditBalancePercent(available, total);
  const max = Math.max(total, available, 1);
  return (
    <div
      className="app-plan__meter"
      role="progressbar"
      aria-label={copy.shell.availableCreditsLabel}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={available}
      aria-valuetext={copy.shell.creditsRemaining(available, total)}
    >
      <span className="app-plan__meter-fill" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** Compact plan and credit summary from the backend workspace snapshot. */
export function SidebarPlan({
  billing,
  rail,
  onNavigate,
}: {
  billing: WorkspaceBillingSnapshot;
  rail: boolean;
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(false);
  const action = planAction(billing);
  const total = billing.effectiveAllocatedCredits;
  const available = billing.availableCredits;
  const remaining = copy.shell.creditsRemaining(available, total);
  const summary = `${billing.planName} plan · ${remaining}`;

  useEffect(() => {
    if (!rail) setOpen(false);
  }, [rail]);

  const actionLink = (onAction?: () => void) => (
    <Link
      to={action.to}
      className="app-plan__action"
      onClick={() => {
        onAction?.();
        onNavigate();
      }}
    >
      {action.label}
    </Link>
  );

  if (rail) {
    return (
      <Popover
        open={open}
        onOpenChange={setOpen}
        side="right"
        align="start"
        aria-label={copy.shell.planAndCredits}
        className="app-plan__popover"
        trigger={
          <button
            type="button"
            className="app-plan__rail-trigger"
            aria-label={`${summary}. ${action.label}`}
            title={summary}
          >
            <Coins size={SIDEBAR_ICON_SIZE} strokeWidth={1.8} aria-hidden="true" />
          </button>
        }
      >
        <div className="app-plan__popover">
          <p className="app-plan__name">{billing.planName}</p>
          <p className="app-plan__balance">{remaining}</p>
          <CreditMeter available={available} total={total} />
          {actionLink(() => setOpen(false))}
        </div>
      </Popover>
    );
  }

  return (
    <section className="app-plan" aria-label={copy.shell.planAndCredits}>
      <p className="app-plan__name">{billing.planName}</p>
      <p className="app-plan__balance">{remaining}</p>
      <CreditMeter available={available} total={total} />
      {actionLink()}
    </section>
  );
}
