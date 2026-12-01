export const DEFAULT_COUNTRY_CODE = 'GH' as const;
export const DEFAULT_CURRENCY = 'GHS' as const;
export const DEFAULT_CURRENCY_SYMBOL = 'GH₵' as const;
export const DEFAULT_TIMEZONE = 'Africa/Accra' as const;
export const DEFAULT_LOCALE = 'en-GH' as const;

export const SUPPORTED_CURRENCIES = ['GHS', 'USD', 'GBP', 'EUR', 'XOF', 'NGN'] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export const CURRENCY_METADATA: Record<
  CurrencyCode,
  { code: CurrencyCode; symbol: string; name: string; decimals: number }
> = {
  GHS: { code: 'GHS', symbol: 'GH₵', name: 'Ghana Cedi', decimals: 2 },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2 },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2 },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2 },
  XOF: { code: 'XOF', symbol: 'CFA', name: 'West African CFA Franc', decimals: 0 },
  NGN: { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', decimals: 2 },
};

/** All 16 official administrative regions of Ghana */
export const GHANA_REGIONS = [
  'Ahafo',
  'Ashanti',
  'Bono',
  'Bono East',
  'Central',
  'Eastern',
  'Greater Accra',
  'North East',
  'Northern',
  'Oti',
  'Savannah',
  'Upper East',
  'Upper West',
  'Volta',
  'Western',
  'Western North',
] as const;

export type GhanaRegion = (typeof GHANA_REGIONS)[number];

export const GHANA_PHONE_REGEX = /^\+233[1-9]\d{8}$/;
export const GHANA_CARD_REGEX = /^GHA-\d{9}-\d$/;
export const GHANA_NHIS_REGEX = /^\d{8,10}$/;
export const GHANA_SSNIT_REGEX = /^(?:[A-Z]\d{12}|\d{9,13})$/;
export const GHANA_TIN_REGEX = /^[PC]\d{10}$/;
export const GHANA_POST_GPS_REGEX = /^[A-Z]{2}-\d{3,4}-\d{4}$/;
export const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;
