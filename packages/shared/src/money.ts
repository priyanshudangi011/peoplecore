/**
 * Exact monetary helpers using integer minor units (e.g. paise / cents) and BigInt.
 * Never use floating-point arithmetic for authoritative salary calculations.
 */

export function parseDecimalToMinorUnits(value: string | number, scale = 2): bigint {
  const str = String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    throw new Error(`Invalid decimal monetary string: "${str}"`);
  }
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [intPart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = (fracPart + '0'.repeat(scale)).slice(0, scale);
  const remainder = fracPart.slice(scale);
  let minor = BigInt(intPart) * BigInt(10 ** scale) + BigInt(paddedFrac || '0');
  // ROUND_HALF_UP for deterministic rounding when extra digits are present
  if (remainder.length > 0 && Number(remainder[0]) >= 5) {
    minor += 1n;
  }
  return negative ? -minor : minor;
}

export function formatMinorUnitsToDecimal(minor: bigint, scale = 2): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const factor = BigInt(10 ** scale);
  const intPart = abs / factor;
  const fracPart = (abs % factor).toString().padStart(scale, '0');
  return `${negative ? '-' : ''}${intPart.toString()}.${fracPart}`;
}

export function sumMinorUnits(values: readonly bigint[]): bigint {
  return values.reduce((acc, v) => acc + v, 0n);
}

export function isValidDecimalMoney(value: string): boolean {
  return /^-?\d+(\.\d{1,4})?$/.test(value.trim());
}
