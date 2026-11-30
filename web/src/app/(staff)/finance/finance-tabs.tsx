import { ModuleTabs } from "@/components/ui";

/** Module title shared by every finance page (the page's own name goes first in the subtitle). */
export const FINANCE_TITLE = "Finance Management 360°";

/** The finance module's sections, in ERP 360 order. */
export const FINANCE_TABS = [
  ["/finance", "Dashboard"],
  ["/finance/income", "Income & Fees"],
  ["/finance/expenses", "Expenditure"],
  ["/finance/pay", "Payments & Transfers"],
  ["/finance/accounts", "Accounts"],
  ["/finance/receivables", "Receivable / Payable"],
  ["/finance/budgets", "Budgets & Approvals"],
  ["/finance/tenants", "Tenants"],
  ["/finance/reports", "Reports & MIS"],
] as const;

export type FinanceSection = (typeof FINANCE_TABS)[number][0];

/** The finance section strip for PageHeader's `tabs`, with the current page marked. */
export function FinanceTabs({ active }: { active: FinanceSection }) {
  return <ModuleTabs label="Finance sections" items={FINANCE_TABS.map(([href, label]) => ({ href, label, active: href === active }))} />;
}
