import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { getLockData, setLockData } from './store'

export const MIN_PASSWORD_LENGTH = 4

const hash = (password: string, salt: Buffer): Buffer => scryptSync(password.normalize('NFC'), salt, 32)

export function isLockEnabled(): boolean {
  const d = getLockData()
  return !!d.salt && !!d.hash
}

export function verifyPassword(password: string): boolean {
  const d = getLockData()
  if (!d.salt || !d.hash || typeof password !== 'string') return false
  const expected = Buffer.from(d.hash, 'hex')
  const actual = hash(password, Buffer.from(d.salt, 'hex'))
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export function savePassword(password: string): boolean {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) return false
  const salt = randomBytes(16)
  setLockData({ salt: salt.toString('hex'), hash: hash(password, salt).toString('hex') })
  return true
}

export function removePassword(): void {
  setLockData({})
}
