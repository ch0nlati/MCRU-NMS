const env = process.env.NODE_ENV ?? "development";
const cookieSecure =
  process.env.COOKIE_SECURE === "true" ||
  (env === "production" && process.env.COOKIE_SECURE !== "false");

export const config = {
  env,
  port: Number(process.env.PORT ?? 4000),
  internalToken: process.env.INTERNAL_TOKEN ?? "dev-internal-token-change-me",
  sessionHours: Number(process.env.SESSION_TTL_HOURS ?? 8),
  cookieSecure,
  dataOrigins: process.env.NMS_DATA_ORIGINS ?? "simulated",
  metricsProvider:
    process.env.METRICS_PROVIDER ??
    (process.env.PROMETHEUS_URL ? "prometheus" : process.env.NODE_ENV === "production" ? "none" : "simulated"),
  prometheusUrl: process.env.PROMETHEUS_URL ?? "",
  smtpUrl: process.env.SMTP_URL ?? "",
  mailFrom: process.env.MAIL_FROM ?? "nms@mcru.local",
  emailMode: process.env.EMAIL_MODE ?? (process.env.SMTP_URL ? "smtp" : "log"),
  publicUrl: process.env.PUBLIC_URL ?? "http://localhost:3000",
  gitRemote: process.env.CONFIG_GIT_REMOTE ?? "",
  gitBranch: process.env.CONFIG_GIT_BRANCH ?? "main",
  gitRetry: Number(process.env.CONFIG_GIT_RETRY ?? 2),
  gitRetryDelayMs: Number(process.env.CONFIG_GIT_RETRY_DELAY_MS ?? 400),
  schedulerEnabled: process.env.SCHEDULER_ENABLED !== "false",
  schedulerLeaseMs: Number(process.env.SCHEDULER_LEASE_MS ?? 60_000),
  allowProdDiscovery: process.env.ALLOW_PROD_DISCOVERY === "true",
};

