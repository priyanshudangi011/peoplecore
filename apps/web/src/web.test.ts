import { describe, expect, it } from 'vitest';
import { formatMoney } from './lib/api';

describe('web formatting helpers', () => {
  it('formats INR and USD currencies cleanly', () => {
    expect(formatMoney('110000.00', 'INR')).toContain('1,10,000');
    expect(formatMoney('2500.50', 'USD')).toContain('2,500.50');
    expect(formatMoney(null)).toBe('—');
  });
});
