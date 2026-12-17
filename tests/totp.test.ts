// Wektory testowe z RFC 6238 (SHA-1, sekret "12345678901234567890"), kody 6-cyfrowe.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { base32Decode, base32Encode, verifyTotp } from '../src/lib/totp.ts'

const secret = base32Encode(Buffer.from('12345678901234567890'))

test('base32 w obie strony', () => {
  assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  assert.equal(base32Decode(secret).toString(), '12345678901234567890')
})

test('kody z RFC 6238 przechodzą, a drugi raz ten sam krok nie', () => {
  for (const [t, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [2000000000, '279037']] as const) {
    const step = verifyTotp(secret, code, null, t * 1000)
    assert.equal(step, Math.floor(t / 30))
    assert.equal(verifyTotp(secret, code, step, t * 1000), null)
  }
  assert.equal(verifyTotp(secret, '000000', null, 59_000), null)
  assert.equal(verifyTotp(secret, 'abc', null, 59_000), null)
})
