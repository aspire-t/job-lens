type LogLevel = 'info' | 'warn' | 'error'

function emit(level: LogLevel, event: string, fields: Record<string, unknown> = {}) {
  const safeFields = { ...fields }
  const forbidden = ['cookie', 'token', 'inviteCode', 'resumeText', 'description', 'raw']
  forbidden.forEach((key) => {
    if (key in safeFields) safeFields[key] = '[redacted]'
  })
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...safeFields })
  if (level === 'error') console.error(line)
  else console.log(line)
}

export const logger = {
  info: (event: string, fields?: Record<string, unknown>) => emit('info', event, fields),
  warn: (event: string, fields?: Record<string, unknown>) => emit('warn', event, fields),
  error: (event: string, fields?: Record<string, unknown>) => emit('error', event, fields)
}
