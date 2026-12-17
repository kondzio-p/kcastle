/** Maskowanie danych osobowych w trybie prywatności (np. przy udostępnianiu ekranu). */
export function maskEmail(email: string | null | undefined, on: boolean) {
  if (!email || !on) return email ?? null
  const [user, domain] = email.split('@')
  return `${user.slice(0, 2)}•••@${domain ?? ''}`
}

export function maskName(name: string | null | undefined, on: boolean) {
  if (!name || !on) return name ?? null
  const [first, ...rest] = name.trim().split(/\s+/)
  return rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first
}

export function maskIp(ip: string | null | undefined, on: boolean) {
  if (!ip || !on) return ip ?? null
  if (ip.includes(':')) return `${ip.split(':').slice(0, 2).join(':')}:••••`
  const parts = ip.split('.')
  return `${parts[0]}.${parts[1]}.•.•`
}
