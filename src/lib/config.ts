export const config = {
  sessionSecret: process.env.SESSION_SECRET ?? 'joblens-dev-session-secret',
  inviteCode: process.env.INVITE_CODE ?? 'JOBLENS-INVITE-2026',
  retentionDays: Number(process.env.JOB_RETENTION_DAYS ?? '30'),
  cacheTtlMinutes: Number(process.env.CACHE_TTL_MINUTES ?? '15'),
  llmApiKey: process.env.LLM_API_KEY ?? '',
  llmBaseUrl: process.env.LLM_BASE_URL ?? '',
  llmModel: process.env.LLM_MODEL ?? 'gpt-4o-mini',
  notifyWebhook: process.env.NOTIFY_WEBHOOK ?? '',
  cronSecret: process.env.CRON_SECRET ?? 'joblens-local-cron',
  bossBatchEnabled: process.env.BOSS_BATCH_ENABLED !== 'false',
  bossExtensionId: process.env.BOSS_EXTENSION_ID ?? ''
}
