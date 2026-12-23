export function buildEnvelope(input: {
  ok: boolean
  command: string
  driver: string
  data?: Record<string, unknown>
  error?: { code: string; message: string; details?: Record<string, unknown> } | null
  hints?: { next_actions: string[]; operator_actions: string[] }
  extra?: Record<string, unknown>
}): Record<string, unknown> {
  const {
    ok,
    command,
    driver,
    data,
    error,
    hints = { next_actions: [], operator_actions: [] },
    extra = {}
  } = input
  return {
    ok,
    schema_version: '1.0',
    command,
    ...(driver ? { driver } : {}),
    data: data ?? {},
    error: error ?? null,
    hints,
    ...extra
  }
}
