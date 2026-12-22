type Country = { code: string; name: string };




const POPULAR_COUNTRIES: Country[] = [
  { code: "US", name: "United States" },
  { code: "GB", name: "United Kingdom" },
  { code: "DE", name: "Germany" },
  { code: "CA", name: "Canada" },
  { code: "AU", name: "Australia" },
  { code: "SG", name: "Singapore" },
  { code: "AE", name: "United Arab Emirates" },
  { code: "SA", name: "Saudi Arabia" },
  { code: "FR", name: "France" },
  { code: "ES", name: "Spain" },
  { code: "IT", name: "Italy" },
  { code: "NL", name: "Netherlands" },
  { code: "CN", name: "China" },
  { code: "JP", name: "Japan" },
  { code: "KR", name: "South Korea" },
  { code: "BR", name: "Brazil" },
  { code: "MX", name: "Mexico" },
];

// Complete list (ISO 3166-1 alpha-2). Names kept concise.
const ALL_COUNTRIES: Country[] = [
  // A
  { code: "AF", name: "Afghanistan" },
  { code: "AL", name: "Albania" },
  { code: "DZ", name: "Algeria" },
  { code: "AD", name: "Andorra" },
  { code: "AO", name: "Angola" },
  { code: "AG", name: "Antigua and Barbuda" },
  { code: "AR", name: "Argentina" },
  { code: "AM", name: "Armenia" },
  { code: "AU", name: "Australia" },
  { code: "AT", name: "Austria" },
  { code: "AZ", name: "Azerbaijan" },
  { code: "AX", name: "Åland Islands" },
  // B
  { code: "BS", name: "Bahamas" },
  { code: "BH", name: "Bahrain" },
  { code: "BD", name: "Bangladesh" },
  { code: "BB", name: "Barbados" },
  { code: "BY", name: "Belarus" },
  { code: "BE", name: "Belgium" },
  { code: "BZ", name: "Belize" },
  { code: "BJ", name: "Benin" },
  { code: "BT", name: "Bhutan" },
  { code: "BO", name: "Bolivia" },
  { code: "BA", name: "Bosnia and Herzegovina" },
  { code: "BW", name: "Botswana" },
  { code: "BR", name: "Brazil" },       // (popular duplicate okay; will be deduped later)
  { code: "BN", name: "Brunei" },
  { code: "BG", name: "Bulgaria" },
  { code: "BF", name: "Burkina Faso" },
  { code: "BI", name: "Burundi" },
  // C
  { code: "CV", name: "Cabo Verde" },
  { code: "KH", name: "Cambodia" },
  { code: "CM", name: "Cameroon" },
  { code: "CA", name: "Canada" },
  { code: "CF", name: "Central African Republic" },
  { code: "TD", name: "Chad" },
  { code: "CL", name: "Chile" },
  { code: "CN", name: "China" },
  { code: "CO", name: "Colombia" },
  { code: "KM", name: "Comoros" },
  { code: "CD", name: "Congo (DRC)" },
  { code: "CG", name: "Congo (Republic)" },
  { code: "CR", name: "Costa Rica" },
  { code: "CI", name: "Côte d’Ivoire" },
  { code: "HR", name: "Croatia" },
  { code: "CU", name: "Cuba" },
  { code: "CY", name: "Cyprus" },
  { code: "CZ", name: "Czechia" },
  // D
  { code: "DK", name: "Denmark" },
  { code: "DJ", name: "Djibouti" },
  { code: "DM", name: "Dominica" },
  { code: "DO", name: "Dominican Republic" },
  // E
  { code: "EC", name: "Ecuador" },
  { code: "EG", name: "Egypt" },
  { code: "SV", name: "El Salvador" },
  { code: "GQ", name: "Equatorial Guinea" },
  { code: "ER", name: "Eritrea" },
  { code: "EH", name: "Western Sahara" },
  { code: "EE", name: "Estonia" },
  { code: "SZ", name: "Eswatini" },
  { code: "ET", name: "Ethiopia" },
  // F
  { code: "FJ", name: "Fiji" },
  { code: "FI", name: "Finland" },
  { code: "FR", name: "France" },
  { code: "FO", name: "Faroe Islands" },

  // G
  { code: "GA", name: "Gabon" },
  { code: "GM", name: "Gambia" },
  { code: "GE", name: "Georgia" },
  { code: "DE", name: "Germany" },
  { code: "GH", name: "Ghana" },
  { code: "GR", name: "Greece" },
  { code: "GL", name: "Greenland" },
  { code: "GD", name: "Grenada" },
  { code: "GT", name: "Guatemala" },
  { code: "GN", name: "Guinea" },
  { code: "GW", name: "Guinea-Bissau" },
  { code: "GY", name: "Guyana" },
  // H
  { code: "HT", name: "Haiti" },
  { code: "HK", name: "Hong Kong" },

  { code: "HN", name: "Honduras" },
  { code: "HU", name: "Hungary" },
  // I
  { code: "IS", name: "Iceland" },
  { code: "IN", name: "India" },
  { code: "ID", name: "Indonesia" },
  { code: "IR", name: "Iran" },
  { code: "IQ", name: "Iraq" },
  { code: "IE", name: "Ireland" },
  { code: "IL", name: "Israel" },
  { code: "IT", name: "Italy" },
  // J
  { code: "JM", name: "Jamaica" },
  { code: "JP", name: "Japan" },
  { code: "JO", name: "Jordan" },
  // K
  { code: "KZ", name: "Kazakhstan" },
  { code: "KE", name: "Kenya" },
  { code: "KI", name: "Kiribati" },
  { code: "KW", name: "Kuwait" },
  { code: "KG", name: "Kyrgyzstan" },
  // L
  { code: "LA", name: "Laos" },
  { code: "LV", name: "Latvia" },
  { code: "LB", name: "Lebanon" },
  { code: "LS", name: "Lesotho" },
  { code: "LR", name: "Liberia" },
  { code: "LY", name: "Libya" },
  { code: "LI", name: "Liechtenstein" },
  { code: "LT", name: "Lithuania" },
  { code: "LU", name: "Luxembourg" },
  // M
  { code: "MG", name: "Madagascar" },
  { code: "MW", name: "Malawi" },
  { code: "MY", name: "Malaysia" },
  { code: "MV", name: "Maldives" },
  { code: "ML", name: "Mali" },
  { code: "MO", name: "Macao" },
  { code: "MT", name: "Malta" },
  { code: "MH", name: "Marshall Islands" },
  { code: "MR", name: "Mauritania" },
  { code: "MU", name: "Mauritius" },
  { code: "MX", name: "Mexico" },
  { code: "FM", name: "Micronesia" },
  { code: "MD", name: "Moldova" },
  { code: "MC", name: "Monaco" },
  { code: "MN", name: "Mongolia" },
  { code: "ME", name: "Montenegro" },
  { code: "MA", name: "Morocco" },
  { code: "MZ", name: "Mozambique" },
  { code: "MM", name: "Myanmar" },
  // N
  { code: "NA", name: "Namibia" },
  { code: "NR", name: "Nauru" },
  { code: "NP", name: "Nepal" },
  { code: "NL", name: "Netherlands" },
  { code: "NC", name: "New Caledonia" },
  { code: "NZ", name: "New Zealand" },
  { code: "NI", name: "Nicaragua" },
  { code: "NE", name: "Niger" },
  { code: "NG", name: "Nigeria" },
  { code: "KP", name: "North Korea" },
  { code: "MK", name: "North Macedonia" },
  { code: "NO", name: "Norway" },
  // O
  { code: "OM", name: "Oman" },
  // P
  { code: "PK", name: "Pakistan" },
  { code: "PF", name: "French Polynesia" },
  { code: "PW", name: "Palau" },
  { code: "PS", name: "Palestine" },
  { code: "PR", name: "Puerto Rico" },
  { code: "PA", name: "Panama" },
  { code: "PG", name: "Papua New Guinea" },
  { code: "PY", name: "Paraguay" },
  { code: "PE", name: "Peru" },
  { code: "PH", name: "Philippines" },
  { code: "PL", name: "Poland" },
  { code: "PT", name: "Portugal" },
  // Q
  { code: "QA", name: "Qatar" },
  // R
  { code: "RO", name: "Romania" },
  { code: "RU", name: "Russia" },
  { code: "RE", name: "Réunion" },
  { code: "RW", name: "Rwanda" },
  // S
  { code: "KN", name: "Saint Kitts and Nevis" },
  { code: "LC", name: "Saint Lucia" },
  { code: "VC", name: "Saint Vincent and the Grenadines" },
  { code: "WS", name: "Samoa" },
  { code: "SM", name: "San Marino" },
  { code: "ST", name: "Sao Tome and Principe" },
  { code: "SA", name: "Saudi Arabia" },
  { code: "SN", name: "Senegal" },
  { code: "RS", name: "Serbia" },
  { code: "SC", name: "Seychelles" },
  { code: "SL", name: "Sierra Leone" },
  { code: "SG", name: "Singapore" },
  { code: "SK", name: "Slovakia" },
  { code: "SI", name: "Slovenia" },
  { code: "SB", name: "Solomon Islands" },
  { code: "SO", name: "Somalia" },
  { code: "ZA", name: "South Africa" },
  { code: "KR", name: "South Korea" },
  { code: "SS", name: "South Sudan" },
  { code: "ES", name: "Spain" },
  { code: "LK", name: "Sri Lanka" },
  { code: "SD", name: "Sudan" },
  { code: "SR", name: "Suriname" },
  { code: "SE", name: "Sweden" },
  { code: "CH", name: "Switzerland" },
  { code: "SY", name: "Syria" },
  // T
  { code: "TW", name: "Taiwan" },
  { code: "TJ", name: "Tajikistan" },
  { code: "TZ", name: "Tanzania" },
  { code: "TH", name: "Thailand" },
  { code: "TL", name: "Timor-Leste" },
  { code: "TG", name: "Togo" },
  { code: "TO", name: "Tonga" },
  { code: "TT", name: "Trinidad and Tobago" },
  { code: "TN", name: "Tunisia" },
  { code: "TR", name: "Türkiye" },
  { code: "TM", name: "Turkmenistan" },
  { code: "TV", name: "Tuvalu" },
  // U
  { code: "UG", name: "Uganda" },
  { code: "UA", name: "Ukraine" },
  { code: "AE", name: "United Arab Emirates" },
  { code: "GB", name: "United Kingdom" },
  { code: "US", name: "United States" },
  { code: "UY", name: "Uruguay" },
  { code: "UZ", name: "Uzbekistan" },
  // V
  { code: "VU", name: "Vanuatu" },
  { code: "VE", name: "Venezuela" },
  { code: "VA", name: "Vatican City" },
  { code: "VN", name: "Vietnam" },

  // X
  { code: "XK", name: "Kosovo" },

  // Y
  { code: "YE", name: "Yemen" },
  // Z
  { code: "ZM", name: "Zambia" },
  { code: "ZW", name: "Zimbabwe" },
];

// Build final ordered list with popular pinned on top (no duplicates)
export const COUNTRY_OPTIONS: Country[] = (() => {
  const popularCodes = new Set(POPULAR_COUNTRIES.map(c => c.code));
  const rest = ALL_COUNTRIES
    .filter(c => !popularCodes.has(c.code))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [...POPULAR_COUNTRIES, ...rest];
})();

export const countriesForRegions = (regions: ReadonlyArray<Region>): string[] => {
  const out = new Set<string>();
  regions.forEach((r) => {
    const set = REGION_MAP[r];
    if (set) set.forEach((cc) => out.add(cc));
  });
  // nice sort using your code→name map
  return Array.from(out).sort((a, b) => {
    const an = codeToName.get(a) || a;
    const bn = codeToName.get(b) || b;
    return an.localeCompare(bn);
  });
};

/* =========================
   Region mapping
   ========================= */

export const REGION_OPTIONS = [
  "N America", "LATAM", "Western & Central Europe", "Eastern Europe", "Nordics",
  "Middle East", "Africa", "North Asia", "South East Asia", "Oceania", "South Asia"
] as const;

type Region = typeof REGION_OPTIONS[number];

// Sets are easy to maintain and fast to check
export const REGION_MAP: Record<Region, Set<string>> = {
  "N America": new Set([
    "US", "CA", "MX", "GL" // Greenland
  ]),

  "LATAM": new Set([
    "AR", "BO", "BR", "CL", "CO", "CR", "CU", "DO", "EC", "SV", "GT", "HT", "HN", "JM", "NI", "PA",
    "PY", "PE", "PR", "UY", "VE", "BZ", "GY", "SR",
    "BS", "BB", "TT", "DM", "LC", "KN", "VC"
  ]),

  "Western & Central Europe": new Set([
    "GB", "IE", "FR", "DE", "NL", "BE", "LU", "CH", "AT", "IT", "ES", "PT", "LI", "MC", "SM", "AD", "VA", "MT"
  ]),

  "Eastern Europe": new Set([
    "PL", "CZ", "SK", "HU", "RO", "BG", "UA", "MD", "BY", "RU",
    "BA", "HR", "RS", "SI", "MK", "AL", "ME",
    "GE", "AM", "AZ", "XK"
  ]),

  "Nordics": new Set([
    "SE", "NO", "FI", "DK", "IS", "FO", "AX"
  ]),

  "Middle East": new Set([
    "AE", "SA", "QA", "BH", "KW", "OM", "JO", "LB", "SY", "IQ", "IR", "YE",
    "PS", "TR", "IL"
  ]),

  "Africa": new Set([
    "DZ", "AO", "BJ", "BW", "BF", "BI", "CV", "CM", "CF", "TD", "KM", "CG", "CD", "CI", "DJ",
    "EG", "GQ", "ER", "SZ", "ET", "GA", "GM", "GH", "GN", "GW", "KE", "LS", "LR", "LY", "MG",
    "MW", "ML", "MR", "MU", "MA", "MZ", "NA", "NE", "NG", "RE", "RW", "ST", "SN", "SC", "SL",
    "SO", "ZA", "SS", "SD", "TZ", "TG", "TN", "UG", "EH", "ZM", "ZW"
  ]),

  "North Asia": new Set([
    "CN", "JP", "KR", "TW", "HK", "MO", "MN", "KZ"
  ]),

  "South Asia": new Set([
    "AF", "BD", "BT", "IN", "MV", "NP", "PK", "LK"
  ]),

  "South East Asia": new Set([
    "SG", "MY", "ID", "TH", "VN", "PH", "KH", "LA", "MM", "BN", "TL"
  ]),

  "Oceania": new Set([
    "AU", "NZ", "FJ", "PG", "SB", "TO", "WS", "VU", "NR", "TV", "FM", "PW",
    "KI", "MH", "PF", "NC"
  ]),
};


export const codeToName = new Map(COUNTRY_OPTIONS.map(c => [c.code, c.name]));
export const nameToCode = new Map(COUNTRY_OPTIONS.map(c => [c.name.toLowerCase(), c.code]));

// Deterministic mapper; returns "" if unmapped
export const regionFromCountry = (code?: string): Region | "" => {
  const cc = (code || "").toUpperCase();
  if (!cc) return "";
  for (const r of REGION_OPTIONS) {
    if (REGION_MAP[r]?.has(cc)) return r;
  }
  return "";
};

// Dev-time guard: log any codes present in your country list but missing in REGION_MAP
export function logUnmappedCountries(allCodes: string[]) {
  const covered = new Set<string>();
  for (const r of REGION_OPTIONS) {
    for (const c of REGION_MAP[r]) covered.add(c);
  }
  const missing = allCodes.filter((c) => !covered.has(c));
  if (missing.length) {
    // eslint-disable-next-line no-console
    console.warn("[REGION_MAP] Missing codes:", missing.sort());
  }
}