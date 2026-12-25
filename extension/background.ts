async function importBatch(payload: {
  api: string
  email: string
  invite: string
  jobs: unknown[]
}) {
  const api = String(payload.api || 'http://127.0.0.1:8789').replace(/\/$/, '')
  const login = await fetch(`${api}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ email: payload.email, inviteCode: payload.invite })
  })
  if (!login.ok) throw new Error('职览登录失败，请检查邮箱与邀请码')

  const response = await fetch(`${api}/api/imports/boss/batch`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ items: payload.jobs, confirmed: true })
  })
  const data = await response.json() as { error?: string }
  if (!response.ok) throw new Error(data.error ?? `导入失败：${response.status}`)
  return data
}

chrome.runtime.onMessage.addListener((message: { type?: string; payload?: any }, _sender: unknown, sendResponse: (value: unknown) => void) => {
  if (message?.type === 'COLLECT_VISIBLE') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs: Array<{ id?: number }>) => {
      const tab = tabs[0]
      if (!tab?.id) {
        sendResponse({ jobs: [], error: '未找到当前标签页' })
        return
      }
      chrome.tabs.sendMessage(tab.id, { type: 'READ_VISIBLE' }, (response: unknown) => {
        sendResponse(response ?? { jobs: [] })
      })
    })
    return true
  }

  if (message?.type === 'IMPORT_BATCH' && message.payload) {
    importBatch(message.payload)
      .then((result) => sendResponse(result))
      .catch((error: unknown) => sendResponse({ error: error instanceof Error ? error.message : '导入失败' }))
    return true
  }
})
