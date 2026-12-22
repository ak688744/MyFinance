import { describe, expect, it } from 'vitest';
import { debtFundType, equityFundType } from '../../src/domain/investmentMix/fundType';

describe('equityFundType', () => {
  const rows: [string, string | null, string][] = [
    ['Test Nifty 50 Index Fund Direct Growth', 'Large Cap', 'Index'],
    ['Test ELSS Tax Saver Fund', 'ELSS', 'ELSS'],
    ['Test Tax Saver Fund', null, 'ELSS'],
    ['Test Small Cap Fund', null, 'Small cap'],
    ['Test Bluechip Fund', null, 'Large cap'],
    ['Test Fund', 'Flexi Cap', 'Flexi cap'],
    ['Test Midcap Fund', 'Mid Cap', 'Mid cap'],
    ['Test Opportunities Fund', null, 'Other equity'],
    ['Test ELSS Index Fund', null, 'ELSS'],
    ['Test Large Cap Index Fund', 'Large Cap', 'Index'],
    ['Test Fund', 'Large & Mid Cap', 'Large and mid cap'],
    ['Test Fund', 'Value-Contra', 'Value and contra'],
    ['Test Fund', 'Unknown Style', 'Other equity'],
    ['Test Small Cap Fund', 'Mid Cap', 'Mid cap'],
    ['Test Large Cap Fund', 'Flexi Cap', 'Flexi cap'],
    ['Test Arbitrage Fund', null, 'Other equity'],
    ['Test Liquid Fund', null, 'Other equity'],
    ['Test Short Term Fund', null, 'Other equity'],
    ['Test Fund', 'constructor', 'Other equity'],
  ];
  it.each(rows)('%s / %s -> %s', (name, stored, label) => {
    expect(equityFundType(name, stored).label).toBe(label);
  });
  it('returns a stable key', () => {
    expect(equityFundType('Test Small Cap Fund', null).key).toBe('small_cap');
  });
});

describe('debtFundType', () => {
  const rows: [string, string][] = [
    ['Test Short Term Fund Direct Growth', 'Short duration'],
    ['Test Liquid Fund', 'Overnight and liquid'],
    ['Test Corporate Bond Fund', 'Corporate bond'],
    ['Test Gilt Fund', 'Gilt'],
    ['Test Banking and PSU Debt Fund', 'Banking and PSU'],
    ['Test Strategy Fund', 'Other debt'],
    ['Test Ultra Short Duration Fund', 'Ultra short'],
    ['Test Low Duration Fund', 'Low duration'],
    ['Test Money Market Fund', 'Money market'],
    ['Test Dynamic Bond Fund', 'Dynamic bond'],
    ['Test Credit Risk Fund', 'Credit risk'],
    ['Test Floater Fund', 'Floater'],
  ];
  it.each(rows)('%s -> %s', (name, label) => {
    expect(debtFundType(name).label).toBe(label);
  });
});
