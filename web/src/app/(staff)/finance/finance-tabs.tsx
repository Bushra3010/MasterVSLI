import { Download, Search } from "lucide-react";
import Link from "@/components/link";
import { ModuleTabs } from "@/components/ui";

/** Module title shared by every finance page (the page's own name goes first in the subtitle). */
export const FINANCE_TITLE = "Finance Management 360°";

/** The finance module's sections, in ERP 360 order. */
export const FINANCE_TABS = [
  ["/finance", "Dashboard"],
  ["/finance/income", "Income & Fees"],
  ["/finance/expenses", "Expenditure"],
  ["/finance/vendors", "Vendor Management"],
  ["/finance/accounts", "Accounts"],
  ["/finance/receivables", "Receivable / Payable"],
  ["/finance/transactions", "Transactions"],
  ["/finance/recovery", "Recovery"],
  ["/finance/reports", "Reports & Settings"],
] as const;

/**
 * A finance page. Pay, Budgets & Approvals and Tenants keep their pages but are reached from the toolbar (− Pay),
 * Expenditure / Reports & Settings (Budgets) and the main sidebar (Tenants), so they mark no menu item.
 */
export type FinanceSection = (typeof FINANCE_TABS)[number][0] | "/finance/pay" | "/finance/budgets" | "/finance/tenants";

/** The finance section strip for PageHeader's `tabs`, with the current page marked. */
export function FinanceTabs({ active }: { active: FinanceSection }) {
  return <ModuleTabs label="Finance sections" items={FINANCE_TABS.map(([href, label]) => ({ href, label, active: href === active }))} />;
}

/** The toolbar every finance page starts with: + Receive · − Pay · Search payments · Backup JSON. */
export function FinanceToolbar() {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2" aria-label="Finance quick actions">
      <Link href="/finance/income?entity=mastervlsi#record-income" className="btn-primary" title="Record money received (fees, rent and invoices are recorded in their own modules)">+ Receive</Link>
      <Link href="/finance/pay" className="btn-ghost" title="Pay a bill or vendor, or transfer between accounts">− Pay</Link>
      <form action="/finance/transactions" method="get" role="search" className="flex items-center gap-1">
        <input name="party" placeholder="Party, category or reference" aria-label="Search payments" className="input w-52 py-1 text-[12px]" />
        <button className="btn-ghost"><Search size={14} /> Search payments</button>
      </form>
      <a href="/finance/backup" className="btn-ghost" title="Download every finance record as JSON"><Download size={14} /> Backup JSON</a>
    </div>
  );
}
