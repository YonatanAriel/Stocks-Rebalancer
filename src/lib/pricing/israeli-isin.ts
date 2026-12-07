/** Luhn check digit over an ISIN body (letters count as two digits). */
function checkDigit(body: string): number {
  const digits = [...body].map((c) => parseInt(c, 36).toString()).join('')
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 0) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return (10 - (sum % 10)) % 10
}

/** ISIN of an Israeli-issued security from its TASE number: "IL" + 9-digit number + check digit. */
export function israeliIsin(securityNumber: string): string | null {
  if (!/^\d{6,8}$/.test(securityNumber)) return null
  const body = `IL${securityNumber.padStart(9, '0')}`
  return `${body}${checkDigit(body)}`
}
