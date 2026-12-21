/** Only a decimal uint32 in a shared URL opts into a repeatable session. */
export function sessionSeed(value: string | null) {
  if (value !== null && /^\d{1,10}$/.test(value) && Number(value) <= 0xffffffff)
    return Number(value);
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}
