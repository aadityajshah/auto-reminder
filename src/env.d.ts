interface Env {
  REMINDER_AGENT: DurableObjectNamespace<RandomReminderAgent>;
  /** Secret token required on the /trigger endpoint */
  TRIGGER_SECRET?: string;
  /** Webhook URL for sending SMS (e.g. https://srapi.shahnet.work/v2/send) */
  WEBHOOK_URL?: string;
  /** Sender phone number in E.164 format (e.g. +19843899305) */
  SENDER_NUMBER?: string;
  /** Comma-separated recipient phone numbers in E.164 format */
  RECIPIENT_NUMBERS?: string;
}
