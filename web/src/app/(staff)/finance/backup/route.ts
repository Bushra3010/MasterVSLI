import { getFinance } from "@/lib/server";
import { getSession } from "@/lib/session";

/** Backup JSON: every finance record (accounts, rental, expenses, payments, transfers, budgets, vendors, fees received). Admins only. */
export async function GET() {
  const s = await getSession();
  if (!s || (s.role !== "super_admin" && s.role !== "admin")) return new Response("Forbidden", { status: 403 });
  const d = await (await getFinance()).load();
  const backup = {
    exported_at: new Date().toISOString(),
    accounts: d.accounts, properties: d.properties, units: d.units, tenants: d.tenants, tenancies: d.tenancies, rent_dues: d.dues, tenant_payments: d.tenantPayments,
    utility_bills: d.bills, maintenance_requests: d.maintenance, recurring_payments: d.recurring, expenses: d.expenses, fund_payments: d.fundPayments, payment_sources: d.sources,
    inter_entity_settlements: d.settlements, fund_transfers: d.transfers, budgets: d.budgets, vendors: d.vendors, fee_payments: d.feePayments, invoices: d.invoices, finance_entries: d.entries,
  };
  return new Response(JSON.stringify(backup, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="finance_backup_${d.today}.json"`, "cache-control": "no-store" },
  });
}
