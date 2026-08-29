/**
 * Normalizes merchant names deterministically for identity aggregation
 * (e.g. "SWIGGY*ONLINE 123", "UPI-SWIGGY-BANGALORE" -> "Swiggy").
 */

// Well-known Indian brand lookup dictionary
const KNOWN_MERCHANTS: Record<string, string> = {
  swiggy: 'Swiggy',
  zomato: 'Zomato',
  blinkit: 'Blinkit',
  zepto: 'Zepto',
  instamart: 'Swiggy Instamart',
  bigbasket: 'BigBasket',
  bbdaily: 'BB Daily',
  amazon: 'Amazon',
  flipkart: 'Flipkart',
  myntra: 'Myntra',
  nykaa: 'Nykaa',
  ajio: 'Ajio',
  uber: 'Uber',
  ola: 'Ola',
  rapido: 'Rapido',
  netflix: 'Netflix',
  spotify: 'Spotify',
  prime: 'Amazon Prime',
  hotstar: 'Disney+ Hotstar',
  youtube: 'YouTube Premium',
  apple: 'Apple Services',
  google: 'Google Play',
  starbucks: 'Starbucks',
  mcdonalds: "McDonald's",
  dominos: "Domino's Pizza",
  kfc: 'KFC',
  subway: 'Subway',
  chaayos: 'Chaayos',
  chaipoint: 'Chai Point',
  bluetokai: 'Blue Tokai',
  thirdwave: 'Third Wave Coffee',
  cultfit: 'Cult.fit',
  cult: 'Cult.fit',
  apollo: 'Apollo Pharmacy',
  pharmeasy: 'PharmEasy',
  netmeds: 'Netmeds',
  tata1mg: 'Tata 1mg',
  airtel: 'Airtel',
  jio: 'Jio',
  vodafone: 'Vi',
  bescom: 'BESCOM',
  tneb: 'TNEB',
  tatapower: 'Tata Power',
  actfibernet: 'ACT Fibernet',
  zerodha: 'Zerodha',
  groww: 'Groww',
  cred: 'CRED',
  irctc: 'IRCTC',
  makemytrip: 'MakeMyTrip',
  easemytrip: 'EaseMyTrip',
  redbus: 'RedBus',
  indigo: 'IndiGo',
  decathlon: 'Decathlon',
  ikea: 'IKEA',
  croma: 'Croma',
  reliancedigital: 'Reliance Digital',
  shell: 'Shell Fuel',
  iocl: 'Indian Oil',
  bpcl: 'Bharat Petroleum',
  hpcl: 'HPCL Fuel',
};

export class MerchantIdentity {
  /**
   * Returns a normalized canonical name for a given merchant string.
   * Strips POS/UPI IDs, numbers, asterisks, and noise prefixes.
   */
  public static normalize(rawMerchant: string): string {
    if (!rawMerchant || !rawMerchant.trim()) {
      return 'Unknown Merchant';
    }

    let clean = rawMerchant.trim();

    // 1. Remove UPI prefix if present
    clean = clean.replace(/^(UPI[-_/]|POS[-_/]|NEFT[-_/]|IMPS[-_/]|ACH[-_/])/i, '');

    // 2. Remove trailing reference numbers or transaction IDs
    clean = clean.replace(/[*#_\-\/]\s*[0-9A-Z]+$/i, '');
    clean = clean.replace(/\s+[0-9]{4,}$/, '');

    const lower = clean.toLowerCase().replace(/[^a-z0-9]/g, '');

    // 3. Match against known merchants dictionary
    for (const [key, canonical] of Object.entries(KNOWN_MERCHANTS)) {
      if (lower.includes(key)) {
        return canonical;
      }
    }

    // 4. Clean up capitalization for unknown merchants
    return clean
      .split(/\s+/)
      .map((word) => {
        if (word.length <= 1) return word.toUpperCase();
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      })
      .join(' ');
  }
}
