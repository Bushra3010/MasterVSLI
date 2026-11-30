import { ModuleTabs } from "@/components/ui";

const TABS = [
  ["/portal/earn", "Earn & Rewards"],
  ["/portal/earn/activities", "My Activities"],
  ["/portal/earn/history", "Rewards History"],
  ["/portal/earn/ambassador", "Brand Ambassador"],
] as const;

/** The one section strip shared by every Earn & Rewards page. */
export function EarnTabs({ active }: { active: (typeof TABS)[number][0] }) {
  return <ModuleTabs label="Earn & Rewards sections" items={TABS.map(([href, label]) => ({ href, label, active: href === active }))} />;
}
