export type MixHolding = {
  schemeId: number;
  schemeName: string;
  category: 'equity' | 'debt' | 'hybrid' | 'other' | null;
  subCategory: string | null;
  valueInr: number; // already summed across accounts, > 0
  valuedAtCost: boolean; // scheme has no AMFI code
  snapshot: { sector: string | null; weightPct: number }[] | null;
};

export type MixFixedAsset = {
  assetId: number;
  assetClass: 'fd' | 'ppf' | 'epf' | 'nps';
  name: string;
  valueInr: number;
  valuationStrategy: 'computed' | 'manual' | 'market';
};

export type MixCashInput = { valueInr: number; asOf: string } | null;

export type PortfolioMixInput = {
  holdings: MixHolding[];
  fixedAssets: MixFixedAsset[];
  cash: MixCashInput;
  today: string;
};

export type MixBucketKey = 'equity' | 'hybrid' | 'debt' | 'fixed_income' | 'cash' | 'unclassified';

export type MixFundRef = { schemeId: number; name: string; valueInr: number; typeLabel?: string };

export type MixSlice = {
  key: MixBucketKey;
  label: string;
  valueInr: number;
  pct: number;
  funds?: MixFundRef[];
};

export type TypeBucket = {
  key: string;
  label: string;
  valueInr: number;
  pct: number;
  funds: MixFundRef[];
};

export type SectorBucket = { key: string; valueInr: number; pct: number };

export type PortfolioMix = {
  asOf: string;
  totalInr: number;
  assetClass: MixSlice[];
  cash: { valueInr: number; asOf: string; staleDays: number } | null;
  sector: {
    equityInr: number;
    coveredInr: number;
    coveragePct: number;
    uncovered: MixFundRef[];
    buckets: SectorBucket[];
  };
  equity: { totalInr: number; buckets: TypeBucket[] };
  debt: {
    funds: { totalInr: number; buckets: TypeBucket[] };
    fixedIncome: { totalInr: number; items: MixFixedAsset[] };
  };
  notes: string[];
};
