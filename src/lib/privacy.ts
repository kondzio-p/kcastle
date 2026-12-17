import { cookies } from 'next/headers'

export const PRIVACY_COOKIE = 'kcastle_privacy'

export async function privacyOn() {
  return (await cookies()).get(PRIVACY_COOKIE)?.value === '1'
}
