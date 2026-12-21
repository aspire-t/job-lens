import { config } from './config'
import { db } from './db'

export async function isInviteValid(code: string) {
  if (code === config.inviteCode) return true
  const record = await db.inviteCode.findUnique({ where: { code } })
  return Boolean(record && !record.usedAt)
}

export async function markInviteUsed(code: string, userId: string) {
  const existing = await db.inviteCode.findUnique({ where: { code } })
  if (existing) {
    await db.inviteCode.update({ where: { code }, data: { usedAt: new Date(), usedBy: userId } })
  }
}
