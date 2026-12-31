export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const g = globalThis as typeof globalThis & { __chithilaServerPollerStarted?: boolean };
    if (g.__chithilaServerPollerStarted) return;
    g.__chithilaServerPollerStarted = true;

    const intervalMs = Math.max(
      10_000,
      Number(process.env.SERVER_MAIL_POLL_MS || 15_000)
    );

    const { runMailSyncCycle } = await import("./lib/mailSync");
    const { runReminderWatchdog } = await import("./lib/secondBrain");

    // Initial check shortly after server startup, then continuous 24/7 polling
    setTimeout(() => {
      void runMailSyncCycle({ force: false, background: true }).catch((err) =>
        console.warn("Initial 24/7 mail sync warning:", err)
      );
      void runReminderWatchdog().catch((err) =>
        console.warn("Initial 24/7 reminder watchdog warning:", err)
      );
    }, 5000);

    const timer = setInterval(() => {
      void runMailSyncCycle({ force: false, background: true }).catch((err) =>
        console.warn("24/7 mail poller warning:", err)
      );
    }, intervalMs);

    // Check due WhatsApp reminders every 15 seconds so 2-minute reminders fire right on time
    const reminderTimer = setInterval(() => {
      void runReminderWatchdog().catch((err) =>
        console.warn("24/7 reminder watchdog warning:", err)
      );
    }, 15_000);

    if (typeof timer.unref === "function") {
      timer.unref();
    }
    if (typeof reminderTimer.unref === "function") {
      reminderTimer.unref();
    }
  }
}
