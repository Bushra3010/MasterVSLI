import { requireFinance } from "@/lib/session";
import { HideOn } from "@/components/hide-on";
import { FinanceToolbar } from "./finance-tabs";

/** Finance & fund flow is for super admins and admins only. Every finance page starts with the quick-action toolbar. */
export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  await requireFinance();
  return (
    <>
      {/* Tenant Management 360 is its own module in ERP 360: no finance toolbar there. */}
      <HideOn prefix="/finance/tenants"><FinanceToolbar /></HideOn>
      {children}
    </>
  );
}
