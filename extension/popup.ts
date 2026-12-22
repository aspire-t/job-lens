const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const value = (id: string) => byId<HTMLInputElement>(id).value.trim()

let lastSummary: unknown = null

function setStep(step: number) {
  document.querySelectorAll<HTMLElement>('.rail-seg').forEach((segment, index) => {
    segment.classList.toggle('done', index + 1 < step)
    segment.classList.toggle('on', index + 1 === step)
  })
}

function setStatus(message: string, mode = '') {
  const node = byId<HTMLElement>('status')
  node.textContent = message
  node.className = mode ? `status ${mode}` : 'status'
}

function setRisk(message: string | null) {
  const node = byId<HTMLElement>('risk')
  node.hidden = !message
  if (message) byId<HTMLElement>('risk-text').textContent = message
}

byId<HTMLButtonElement>('start').addEventListener('click', async () => {
  const button = byId<HTMLButtonElement>('start')
  const api = value('api').replace(/\/$/, '')
  const payload = {
    keyword: value('keyword'),
    city: value('city'),
    limit: Math.min(30, Math.max(1, Number(value('limit')) || 10)),
    api,
    email: value('email'),
    invite: value('invite')
  }

  button.disabled = true
  setRisk(null)
  setStep(1)
  setStatus('正在读取当前页面…', 'working')

  try {
    const read = await chrome.runtime.sendMessage({ type: 'COLLECT_VISIBLE' })
    if (read?.error) throw new Error(read.error)
    if (read?.risk) {
      setRisk(read.message ?? '页面出现安全验证，请手动处理后重试。')
      setStatus('已停止')
      setStep(0)
      return
    }
    const jobs = read?.jobs ?? []
    if (!jobs.length) {
      const skipped = read?.skipped ? `，跳过 ${read.skipped} 条字段不足的岗位` : ''
      setStatus(`当前页面没有可导入岗位${skipped}。`)
      setStep(0)
      return
    }

    setStep(2)
    setStatus(`读取到 ${jobs.length} 条，正在提交本机导入…`, 'working')
    const result = await chrome.runtime.sendMessage({ type: 'IMPORT_BATCH', payload: { ...payload, jobs } })
    if (result?.error) throw new Error(result.error)

    const counts = result.counts ?? { imported: 0, duplicate: 0, failed: 0 }
    byId<HTMLElement>('res-imported').textContent = String(counts.imported)
    byId<HTMLElement>('res-duplicate').textContent = String(counts.duplicate)
    byId<HTMLElement>('res-failed').textContent = String(counts.failed)
    lastSummary = { keyword: payload.keyword, city: payload.city, ...counts, results: result.results ?? [] }
    byId<HTMLButtonElement>('copy').disabled = false
    setStep(3)
    setStatus(`完成：新增 ${counts.imported}，重复 ${counts.duplicate}，失败 ${counts.failed}。`)
  } catch (error) {
    setStatus(error instanceof Error ? error.message : '任务失败')
    setStep(0)
  } finally {
    button.disabled = false
  }
})

byId<HTMLButtonElement>('copy').addEventListener('click', async () => {
  if (!lastSummary) return
  await navigator.clipboard.writeText(JSON.stringify(lastSummary, null, 2))
  setStatus('结果 JSON 已复制。')
})
