import { inferSubCategory } from '../investmentAnalysis/subCategory';

export type FundType = { key: string; label: string };

const EQUITY_TYPES: Record<string, string> = {
  elss: 'ELSS',
  index: 'Index',
  large_cap: 'Large cap',
  large_mid_cap: 'Large and mid cap',
  mid_cap: 'Mid cap',
  small_cap: 'Small cap',
  flexi_cap: 'Flexi cap',
  multi_cap: 'Multi cap',
  focused: 'Focused',
  value: 'Value and contra',
  other_equity: 'Other equity',
};

/** Normalised stored sub-category (lower-case, no spaces/hyphens/ampersands) -> type key. */
const STORED_TO_KEY: Record<string, string> = {
  elss: 'elss',
  index: 'index',
  indexfund: 'index',
  indexfunds: 'index',
  largecap: 'large_cap',
  largemidcap: 'large_mid_cap',
  largeandmidcap: 'large_mid_cap',
  midcap: 'mid_cap',
  smallcap: 'small_cap',
  flexicap: 'flexi_cap',
  multicap: 'multi_cap',
  focused: 'focused',
  value: 'value',
  contra: 'value',
  valuecontra: 'value',
  valueandcontra: 'value',
};

function equityType(key: string): FundType {
  return { key, label: EQUITY_TYPES[key] };
}

export function equityFundType(schemeName: string, storedSubCategory: string | null): FundType {
  const inferred = inferSubCategory(schemeName)?.key ?? null;
  // ELSS and Index are recognised from the name and beat the stored value
  // (stored data labels Nifty index funds "Large Cap").
  if (inferred === 'elss' || inferred === 'index') return equityType(inferred);

  if (storedSubCategory) {
    const norm = storedSubCategory.toLowerCase().replace(/[\s&-]+/g, '');
    if (Object.hasOwn(STORED_TO_KEY, norm)) return equityType(STORED_TO_KEY[norm]);
  }
  if (inferred && Object.hasOwn(EQUITY_TYPES, inferred)) return equityType(inferred);
  return equityType('other_equity');
}

const DEBT_RULES: { key: string; label: string; test: RegExp }[] = [
  { key: 'overnight_liquid', label: 'Overnight and liquid', test: /\b(overnight|liquid)\b/i },
  { key: 'ultra_short', label: 'Ultra short', test: /\bultra\s*short\b/i },
  { key: 'low_duration', label: 'Low duration', test: /\blow\s*duration\b/i },
  { key: 'money_market', label: 'Money market', test: /\bmoney\s*market\b/i },
  { key: 'short_duration', label: 'Short duration', test: /\bshort\s*(term|duration)\b/i },
  { key: 'banking_psu', label: 'Banking and PSU', test: /\bbanking\s*(&|and)\s*psu\b/i },
  { key: 'corporate_bond', label: 'Corporate bond', test: /\bcorporate\s*bond\b/i },
  { key: 'gilt', label: 'Gilt', test: /\bgilt\b/i },
  { key: 'dynamic_bond', label: 'Dynamic bond', test: /\bdynamic\s*bond\b/i },
  { key: 'credit_risk', label: 'Credit risk', test: /\bcredit\s*risk\b/i },
  { key: 'floater', label: 'Floater', test: /\bfloater\b/i },
];

export function debtFundType(schemeName: string): FundType {
  const name = schemeName.replace(/[-_]/g, ' ');
  for (const r of DEBT_RULES) {
    if (r.test.test(name)) return { key: r.key, label: r.label };
  }
  return { key: 'other_debt', label: 'Other debt' };
}
