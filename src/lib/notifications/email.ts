import { config } from '../config'

export async function notify(message: string) {
  if (!config.notifyWebhook) return { sent: false, reason: 'not-configured' }
  const response = await fetch(config.notifyWebhook, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: message })
  }).catch((error) => {
    console.error('notify_failed', error)
    return null
  })
  if (!response?.ok) return { sent: false, reason: 'delivery-failed' }
  return { sent: true }
}
