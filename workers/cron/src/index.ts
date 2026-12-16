/**
 * MasterVLSI scheduled jobs on Cloudflare Cron Triggers.
 *  - 06:00 IST daily: /api/cron/expiry (validity reminders + auto-expiry, alerts, fee reminders, finance)
 *  - every hour:      /api/cron/reminders (staff calendar reminders over WhatsApp / email)
 *  - every 10 min:    /api/cron/sync (Zoom approvals, attendance and calendar reminders)
 */
export interface Env {
  ERP: Fetcher;
  ERP_URL: string;
  CRON_SECRET: string;
}

const DAILY = "30 0 * * *";
const SYNC = "*/10 * * * *";

export default {
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const call = async (path: string, attempts = 1) => {
      for (let i = 0; i < attempts; i++) {
        try {
          const request = new Request(env.ERP_URL + path, {
            method: "POST", headers: { authorization: `Bearer ${env.CRON_SECRET}` },
          });
          const response = path === "/api/cron/expiry" ? await fetch(request) : await env.ERP.fetch(request);
          console.log(path, response.status);
          await response.body?.cancel();
          if (response.ok) return;
          if (response.status < 500) break;
        } catch {
          console.error(path, "Worker request failed");
        }
        if (i + 1 < attempts) await new Promise(resolve => setTimeout(resolve, 1500 * (i + 1)));
      }
      throw new Error("Scheduled ERP job failed: " + path);
    };
    if (event.cron === SYNC) {
      // Retry only idempotent attendance, never approvals or outbound reminders.
      ctx.waitUntil(call("/api/cron/attendance", 3));
      ctx.waitUntil(call("/api/cron/sync?attendance=separate&calendar=separate"));
      // The hourly event owns the top of the hour, even if delivery is delayed.
      if (new Date(event.scheduledTime).getUTCMinutes() !== 0)
        ctx.waitUntil(call("/api/cron/reminders?calendarOnly=1"));
    } else {
      if (event.cron === DAILY) ctx.waitUntil(call("/api/cron/expiry"));
      ctx.waitUntil(call("/api/cron/reminders"));
    }
  },
} satisfies ExportedHandler<Env>;
