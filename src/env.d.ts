interface Env {
  REMINDER_AGENT: DurableObjectNamespace<RandomReminderAgent>;
  /** Secret token required on the /trigger endpoint */
  TRIGGER_SECRET?: string;
  /** Signal gateway base URL (wrangler var) */
  SIGNAL_API_URL?: string;
  /** Account Secrets Store secret: CF-Access-Client-Id for the signal-cli gateway */
  SIGNAL_ACCESS_CLIENT_ID?: SecretsStoreSecret;
  /** Account Secrets Store secret: CF-Access-Client-Secret for the signal-cli gateway */
  SIGNAL_ACCESS_CLIENT_SECRET?: SecretsStoreSecret;
  /** Account Secrets Store secret: linked Signal number (sender) in E.164 */
  SIGNAL_SENDER?: SecretsStoreSecret;
  /** Account Secrets Store secret: reminder recipient in E.164 */
  SIGNAL_RECIPIENT?: SecretsStoreSecret;
}
