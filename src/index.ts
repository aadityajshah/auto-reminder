import { Agent, routeAgentRequest, unstable_callable } from "agents";

// Hardcoded list of reminder messages
const REMINDER_MESSAGES = [
  "Take a moment to tell Erin you love her and care about her",
  "Tell Erin how much you appreciate her and everything she does",
  "Go give Erin a hug and a kiss. Just because",
  "Get Erin a card today",
  "Get Erin a card and some flowers",
  "Find some time for you and Erin to be intimate",
  "Tell Erin that you want to spend some time together",
  "Schedule a date with Erin",
  "Check-in with Erin to show her you care",
  "Tell Erin she is an amazing mother, and you love her",
  "Send Erin an I Love You text",
  "Go make love to your beautiful wife",
  "Go tell your wife you want her",
  "Go tell your wife you want her",
  "Demonstrate to Erin she is beautiful and a priority",
];

// Configuration
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000; // 3 days in milliseconds
const MIN_INTERVAL_MS = 12 * 60 * 60 * 1000; // 12 hours in milliseconds

// ET (Eastern Time) configuration: 09:00 - 19:00 (9 AM - 7 PM)
// Using fixed offset (UTC-5) - DST handling not required
const ET_OFFSET_HOURS = 5; // ET = UTC-5
const ET_OFFSET_MS = ET_OFFSET_HOURS * 60 * 60 * 1000;
const ET_START_HOUR = 9; // 9 AM ET
const ET_END_HOUR = 19; // 7 PM ET

interface ReminderState {
  windowStart: number; // Unix timestamp (ms) when current window started
  remindersSent: number; // Count sent in current window
  scheduledCount: number; // Total reminders to send this window (1-3)
  scheduledTimes: number[]; // Array of scheduled reminder timestamps (ms)
}

interface WebhookPayload {
  message: string;
  number: string;
  recipients: string[];
}

export class RandomReminderAgent extends Agent<Env, ReminderState> {
  initialState: ReminderState = {
    windowStart: 0,
    remindersSent: 0,
    scheduledCount: 0,
    scheduledTimes: [],
  };

  async onStart() {
    console.log("RandomReminderAgent starting...");
    await this.checkAndScheduleReminders();
  }

  /**
   * Check if we need to schedule new reminders and do so
   */
  async checkAndScheduleReminders() {
    const now = Date.now();
    const windowEnd = this.state.windowStart + THREE_DAYS_MS;

    // Check if we need to start a new window
    if (now >= windowEnd || this.state.windowStart === 0) {
      console.log("Starting new 3-day reminder window");
      await this.startNewWindow(now);
    } else {
      // Continue current window - schedule any remaining reminders
      console.log(
        `Continuing window: ${this.state.remindersSent}/${this.state.scheduledCount} reminders sent`
      );
      await this.scheduleRemainingReminders(now, windowEnd);
    }
  }

  /**
   * Start a new 3-day window with 1-3 random reminders
   */
  async startNewWindow(now: number) {
    // Decide how many reminders this window (1-3)
    const scheduledCount = this.getRandomInt(1, 3);
    const windowEnd = now + THREE_DAYS_MS;

    console.log(
      `Scheduling ${scheduledCount} reminder(s) between ${new Date(now).toISOString()} and ${new Date(windowEnd).toISOString()}`
    );

    // Generate random reminder times using optimized algorithm
    const scheduledTimes = this.generateReminderTimesFast(
      now,
      windowEnd,
      scheduledCount
    );

    // Adjust count if we couldn't schedule all requested reminders
    const actualCount = scheduledTimes.length;
    if (actualCount < scheduledCount) {
      console.log(
        `Adjusted reminder count from ${scheduledCount} to ${actualCount} due to ET time window constraints`
      );
    }

    // Update state
    this.setState({
      windowStart: now,
      remindersSent: 0,
      scheduledCount: actualCount,
      scheduledTimes,
    });

    // Schedule each reminder
    for (const reminderTime of scheduledTimes) {
      const delaySeconds = Math.ceil((reminderTime - now) / 1000);
      if (delaySeconds > 0) {
        console.log(
          `Scheduling reminder for ${new Date(reminderTime).toISOString()} (in ${delaySeconds}s)`
        );
        await this.schedule(delaySeconds, "sendReminder", {
          scheduledTime: reminderTime,
        });
      }
    }
  }

  /**
   * Schedule any remaining reminders for the current window
   */
  async scheduleRemainingReminders(now: number, windowEnd: number) {
    const remainingCount = this.state.scheduledCount - this.state.remindersSent;

    if (remainingCount <= 0) {
      console.log("All reminders sent for this window, waiting for next window");
      // Schedule the window reset check at window end
      const delayToWindowEnd = Math.ceil((windowEnd - now) / 1000);
      await this.schedule(delayToWindowEnd, "checkAndScheduleReminders", {});
      return;
    }

    // Count how many future reminders are already scheduled
    const futureScheduledCount = this.state.scheduledTimes.filter(t => t > now).length;
    const actualRemainingToSchedule = remainingCount - futureScheduledCount;

    if (actualRemainingToSchedule <= 0) {
      console.log(`All ${remainingCount} remaining reminders already scheduled (${futureScheduledCount} future times found)`);
      return;
    }

    console.log(`Need to schedule ${actualRemainingToSchedule} reminder(s) (${futureScheduledCount} already scheduled for future)`);

    // Calculate how many more we need to schedule based on remaining time
    const remainingTime = windowEnd - now;
    const canFitMoreReminders =
      remainingTime >= MIN_INTERVAL_MS * actualRemainingToSchedule;

    if (!canFitMoreReminders) {
      console.log("Not enough time left for more reminders with 12h interval");
      return;
    }

    // Generate new reminder times for remaining reminders using optimized algorithm
    const scheduledTimes = this.generateReminderTimesFast(
      now + MIN_INTERVAL_MS, // Start at least 12h from now
      windowEnd,
      actualRemainingToSchedule
    );

    // Keep only future scheduled times and add new ones
    const futureScheduledTimes = this.state.scheduledTimes.filter(t => t > now);

    // Update scheduled times
    this.setState({
      ...this.state,
      scheduledTimes: [...futureScheduledTimes, ...scheduledTimes],
    });

    // Schedule each reminder
    for (const reminderTime of scheduledTimes) {
      const delaySeconds = Math.ceil((reminderTime - now) / 1000);
      if (delaySeconds > 0) {
        console.log(
          `Scheduling additional reminder for ${new Date(reminderTime).toISOString()} (in ${delaySeconds}s)`
        );
        await this.schedule(delaySeconds, "sendReminder", {
          scheduledTime: reminderTime,
        });
      }
    }
  }

  /**
   * Convert UTC timestamp to ET timestamp (ms since epoch in ET timezone)
   * ET = UTC-5 (fixed offset, no DST handling)
   */
  utcToEtTimestamp(utcTimestamp: number): number {
    return utcTimestamp - ET_OFFSET_MS;
  }

  /**
   * Convert ET timestamp to UTC timestamp
   */
  etToUtcTimestamp(etTimestamp: number): number {
    return etTimestamp + ET_OFFSET_MS;
  }

  /**
   * Get hour (0-23) in ET for a UTC timestamp
   */
  getEtHour(utcTimestamp: number): number {
    const etTimestamp = this.utcToEtTimestamp(utcTimestamp);
    return Math.floor((etTimestamp % 86400000) / 3600000);
  }

  /**
   * Get start of day (00:00) in ET for a UTC timestamp
   * Returns UTC timestamp corresponding to 00:00 ET that day
   */
  getEtDayStart(utcTimestamp: number): number {
    const etTimestamp = this.utcToEtTimestamp(utcTimestamp);
    const etDayStart = Math.floor(etTimestamp / 86400000) * 86400000;
    return this.etToUtcTimestamp(etDayStart);
  }

  /**
   * Optimized reminder time generation
   * Pre-calculates valid time slots, then randomly selects
   */
  generateReminderTimesFast(
    startTime: number,
    endTime: number,
    count: number
  ): number[] {
    // Pre-calculate all valid time windows (9 AM - 7 PM ET) within range
    const validSlots: Array<{ start: number; end: number }> = [];

    // Find the start of the first day
    let dayStart = this.getEtDayStart(startTime);

    // Generate slots for each day in the range
    while (dayStart < endTime) {
      // 9 AM ET = 9 hours after ET day start
      const slotStart = dayStart + ET_START_HOUR * 3600000;
      // 7 PM ET = 19 hours after ET day start
      const slotEnd = dayStart + ET_END_HOUR * 3600000;

      // Clip to our overall time window
      const effectiveStart = Math.max(slotStart, startTime);
      const effectiveEnd = Math.min(slotEnd, endTime);

      if (effectiveStart < effectiveEnd) {
        validSlots.push({ start: effectiveStart, end: effectiveEnd });
      }

      // Move to next day
      dayStart += 24 * 60 * 60 * 1000;
    }

    console.log(
      `Found ${validSlots.length} valid ET time windows (09:00-19:00) within the period`
    );

    if (validSlots.length === 0) {
      return [];
    }

    // Generate all possible reminder times respecting 12h gap
    const times: number[] = [];
    let lastReminderTime = 0;

    for (let i = 0; i < count; i++) {
      // Find valid slots that are at least 12h after the last reminder
      const eligibleSlots = validSlots.filter((slot) => {
        if (lastReminderTime === 0) {
          // First reminder: slot must end after startTime
          return slot.end > startTime;
        }
        // Subsequent reminders: slot must start at least 12h after last reminder
        return slot.start >= lastReminderTime + MIN_INTERVAL_MS;
      });

      if (eligibleSlots.length === 0) {
        console.warn(
          `Cannot schedule reminder ${i + 1}: no valid slots with 12h gap`
        );
        break;
      }

      // Pick a random eligible slot
      const selectedSlot =
        eligibleSlots[this.getRandomInt(0, eligibleSlots.length - 1)];

      // Calculate valid time range within this slot
      const minTime =
        lastReminderTime === 0
          ? Math.max(selectedSlot.start, startTime)
          : Math.max(selectedSlot.start, lastReminderTime + MIN_INTERVAL_MS);
      const maxTime = selectedSlot.end;

      if (minTime >= maxTime) {
        continue;
      }

      // Pick random time within valid range
      const reminderTime = this.getRandomInt(minTime, maxTime);
      times.push(reminderTime);
      lastReminderTime = reminderTime;

      const etHour = this.getEtHour(reminderTime);
      console.log(
        `Scheduled reminder ${times.length} at ${new Date(reminderTime).toISOString()} (${etHour}:00 ET)`
      );
    }

    if (times.length < count) {
      console.warn(
        `Could only schedule ${times.length} of ${count} requested reminders due to time constraints`
      );
    }

    return times.sort((a, b) => a - b);
  }

  /**
   * Get random integer between min and max (inclusive)
   */
  getRandomInt(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  /**
   * Select a random message from the hardcoded list
   */
  getRandomMessage(): string {
    const index = this.getRandomInt(0, REMINDER_MESSAGES.length - 1);
    return REMINDER_MESSAGES[index];
  }

  /**
   * Send reminder webhook
   */
  @unstable_callable()
  async sendReminder(payload: { scheduledTime: number }) {
    const webhookUrl = this.env.WEBHOOK_URL;
    const senderNumber = this.env.SENDER_NUMBER;
    const recipientNumbers = this.env.RECIPIENT_NUMBERS
      ? this.env.RECIPIENT_NUMBERS.split(",").map((n) => n.trim())
      : [];

    if (!webhookUrl || !senderNumber || recipientNumbers.length === 0) {
      console.error("Missing required env vars: WEBHOOK_URL, SENDER_NUMBER, or RECIPIENT_NUMBERS");
      return;
    }

    const message = this.getRandomMessage();
    const webhookPayload: WebhookPayload = {
      message: `❤️Reminder!  - ${message}`,
      number: senderNumber,
      recipients: recipientNumbers,
    };

    console.log(
      `Sending reminder at ${new Date().toISOString()}: ${message}`
    );

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout

      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "authorization": `Bearer ${this.env.TRIGGER_SECRET ?? ""}`,
          "User-Agent": "random-reminder-worker/1.0",
        },
        body: JSON.stringify(webhookPayload),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        console.error(
          `Webhook failed: ${response.status} ${response.statusText}`
        );
        // Could implement retry logic here
      } else {
        console.log(`Webhook sent successfully: ${response.status}`);
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        console.error(`Webhook timeout: Request to ${WEBHOOK_URL} timed out after 5 seconds`);
      } else {
        console.error(`Webhook error:`, error);
      }
    }

    // Update state
    const newRemindersSent = this.state.remindersSent + 1;
    this.setState({
      ...this.state,
      remindersSent: newRemindersSent,
    });

    console.log(
      `Reminder ${newRemindersSent}/${this.state.scheduledCount} sent for this window`
    );

    // If we've sent all reminders for this window, schedule the next window check
    if (newRemindersSent >= this.state.scheduledCount) {
      const windowEnd = this.state.windowStart + THREE_DAYS_MS;
      const now = Date.now();
      const delayToWindowEnd = Math.max(
        0,
        Math.ceil((windowEnd - now) / 1000)
      );

      console.log(
        `All reminders sent. Scheduling next window check in ${delayToWindowEnd}s`
      );
      await this.schedule(delayToWindowEnd, "checkAndScheduleReminders", {});
    }
  }

  /**
   * Public method to manually trigger a reminder check/reschedule
   */
  @unstable_callable()
  async forceCheckAndSchedule() {
    await this.checkAndScheduleReminders();
    return { success: true, message: "Reminder check triggered" };
  }

  /**
   * Handle HTTP requests to the agent
   */
  async onRequest(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Handle internal trigger request
    if (url.pathname.endsWith("/trigger")) {
      await this.checkAndScheduleReminders();
      return new Response(
        JSON.stringify({ success: true, message: "Reminder check triggered" }),
        {
          headers: { "Content-Type": "application/json" },
          status: 200,
        }
      );
    }

    // Handle test request - send immediate test reminder
    if (url.pathname.endsWith("/test")) {
      await this.sendReminder({ scheduledTime: Date.now() });
      return new Response(
        JSON.stringify({ success: true, message: "Test reminder sent" }),
        {
          headers: { "Content-Type": "application/json" },
          status: 200,
        }
      );
    }

    return new Response("Not found", { status: 404 });
  }
}

export default {
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    console.log(`CRON triggered at ${new Date().toISOString()}`);

    // Wake up agent and check scheduling via RPC
    const id = env.REMINDER_AGENT.idFromName("default");
    const agent = env.REMINDER_AGENT.get(id);

    try {
      const result = await agent.forceCheckAndSchedule();
      console.log("CRON scheduling check completed:", result);
    } catch (error) {
      console.error("CRON trigger failed:", error);
      // Don't throw - we don't want to mark the CRON as failed if agent call fails
    }
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Route agent requests
    const agentResponse = await routeAgentRequest(request, env);
    if (agentResponse) {
      return agentResponse;
    }

    // Secret trigger endpoint - requires valid token
    if (url.pathname === "/trigger") {
      // Check for secret token
      const authHeader = request.headers.get("Authorization");
      const expectedToken = env.TRIGGER_SECRET;

      if (!expectedToken) {
        return new Response("Not found", { status: 404 });
      }

      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return new Response("Unauthorized", { status: 401 });
      }

      const token = authHeader.slice(7); // Remove "Bearer " prefix
      if (token !== expectedToken) {
        return new Response("Unauthorized", { status: 401 });
      }

      // Token is valid - trigger the reminder check
      const id = env.REMINDER_AGENT.idFromName("default");
      const agent = env.REMINDER_AGENT.get(id);

      // Check if this is a test request (send immediate reminder)
      const isTest = url.searchParams.get("test") === "true";

      if (isTest) {
        // Send immediate test reminder directly from worker
        const webhookUrl = env.WEBHOOK_URL;
        const senderNumber = env.SENDER_NUMBER;
        const recipientNumbers = env.RECIPIENT_NUMBERS
          ? env.RECIPIENT_NUMBERS.split(",").map((n) => n.trim())
          : [];

        if (!webhookUrl || !senderNumber || recipientNumbers.length === 0) {
          return new Response(
            JSON.stringify({ success: false, error: "Missing required env vars: WEBHOOK_URL, SENDER_NUMBER, or RECIPIENT_NUMBERS" }),
            { headers: { "Content-Type": "application/json" }, status: 500 }
          );
        }

        try {
          const message = REMINDER_MESSAGES[Math.floor(Math.random() * REMINDER_MESSAGES.length)];
          const webhookPayload = {
            message: `❤️Reminder!  - ${message}`,
            number: senderNumber,
            recipients: recipientNumbers,
          };

          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 5000);

          const response = await fetch(webhookUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "authorization": `Bearer ${env.TRIGGER_SECRET ?? ""}`,
              "User-Agent": "random-reminder-worker/1.0",
            },
            body: JSON.stringify(webhookPayload),
            signal: controller.signal,
          });

          clearTimeout(timeoutId);

          if (!response.ok) {
            return new Response(
              JSON.stringify({ success: false, error: `Webhook failed: ${response.status}` }),
              { headers: { "Content-Type": "application/json" }, status: 500 }
            );
          }

          return new Response(
            JSON.stringify({ success: true, message: "Test reminder sent", sent: message }),
            { headers: { "Content-Type": "application/json" }, status: 200 }
          );
        } catch (error) {
          console.error("Test trigger failed:", error);
          return new Response(
            JSON.stringify({ success: false, error: `Test reminder failed: ${error}` }),
            { headers: { "Content-Type": "application/json" }, status: 500 }
          );
        }
      }

      // Regular trigger - use RPC to invoke scheduling logic directly
      try {
        const result = await agent.forceCheckAndSchedule();
        return new Response(
          JSON.stringify({
            success: true,
            message: "Agent triggered and scheduling checked",
            result,
          }),
          {
            headers: { "Content-Type": "application/json" },
            status: 200,
          }
        );
      } catch (error) {
        console.error("Trigger failed:", error);
        return new Response(
          JSON.stringify({
            success: false,
            error: `Agent invocation failed: ${error}`,
          }),
          {
            headers: { "Content-Type": "application/json" },
            status: 500,
          }
        );
      }
    }

    // Return 404 for all other paths - service should not display anything publicly
    return new Response("Not found", { status: 404 });
  },
};
