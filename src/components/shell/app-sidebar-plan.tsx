import { Link } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";

function planAction(plan: WorkspaceBillingSnapshot["plan"]) {
  if (plan === "free") {
    return { label: copy.shell.upgradePlan, to: "/pricing" as const, hash: undefined };
  }
  if (plan === "pro") {
    return { label: copy.shell.upgradeToMax, to: "/pricing" as const, hash: undefined };
  }
  return { label: copy.shell.managePlan, to: "/account" as const, hash: "billing" };
}

/** Authoritative plan and credit summary from the backend workspace snapshot. */
export function SidebarPlan({
  billing,
  collapsed,
  onNavigate,
}: {
  billing: WorkspaceBillingSnapshot;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const action = planAction(billing.plan);
  const total = billing.allocatedCredits;
  const available = billing.availableCredits;
  const percent = total > 0 ? Math.min(100, Math.max(0, Math.round((available / total) * 100))) : 0;
  const summary = `${billing.planName} plan · ${copy.shell.creditsOfTotal(available, total)} available`;

  if (collapsed) {
    return (
      <Link
        to={action.to}
        {...(action.hash ? { hash: action.hash } : {})}
        className="app-plan app-plan--collapsed"
        aria-label={`${summary}. ${action.label}`}
        title={`${summary}\n${action.label}`}
        onClick={onNavigate}
      >
        <span className="app-plan__collapsed-count">{available.toLocaleString("en-US")}</span>
        <span className="app-plan__collapsed-unit">credits</span>
      </Link>
    );
  }

  return (
    <section className="app-plan" aria-label={copy.shell.planAndCredits}>
      <div className="app-plan__head">
        <span className="app-plan__name">{billing.planName}</span>
        <span className="app-plan__balance">
          {available.toLocaleString("en-US")} / {total.toLocaleString("en-US")}
        </span>
      </div>
      <div
        className="app-plan__meter"
        role="progressbar"
        aria-label={copy.shell.availableCreditsLabel}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={available}
      >
        <span className="app-plan__meter-fill" style={{ width: `${percent}%` }} />
      </div>
      <p className="app-plan__caption">{copy.shell.creditsOfTotal(available, total)} available</p>
      <Link
        to={action.to}
        {...(action.hash ? { hash: action.hash } : {})}
        className="app-plan__action"
        onClick={onNavigate}
      >
        {action.label}
      </Link>
    </section>
  );
}
