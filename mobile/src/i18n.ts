// Khmer and English. The English text is the key, so a missing translation
// shows in English. Product names and descriptions come from the database and
// are shown as they were typed.
export type Lang = 'km' | 'en';

let lang: Lang = 'km';
export const setLanguage = (next: Lang) => {
  lang = next;
};

const KM: Record<string, string> = {
  // Messages from the server
  'Something went wrong': 'មានបញ្ហាកើតឡើង',
  'Wrong email or password': 'អ៊ីមែល ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវ',
  'This email is already registered': 'អ៊ីមែលនេះបានចុះឈ្មោះរួចហើយ',
  'email must be an email': 'អ៊ីមែលមិនត្រឹមត្រូវ',
  'Please log in': 'សូមចូលគណនី',
  'Please log in again': 'សូមចូលគណនីម្ដងទៀត',
  'ThrottlerException: Too Many Requests': 'ព្យាយាមច្រើនដងពេក សូមរង់ចាំបន្តិច',
  'Product not found': 'រកមិនឃើញផលិតផល',
  'Your cart is empty': 'កន្ត្រករបស់អ្នកទទេ',
  'Your cart changed, please try again': 'កន្ត្រករបស់អ្នកបានផ្លាស់ប្ដូរ សូមព្យាយាមម្ដងទៀត',

  // Screens and tabs
  Shop: 'ហាង',
  Cart: 'កន្ត្រក',
  Orders: 'ការបញ្ជាទិញ',
  Account: 'គណនី',
  Product: 'ផលិតផល',
  Checkout: 'ទូទាត់ប្រាក់',
  'Log in': 'ចូលគណនី',
  'Log out': 'ចាកចេញ',
  'Log in or register': 'ចូលគណនី ឬចុះឈ្មោះ',

  // Shop and product
  'Search products…': 'ស្វែងរកផលិតផល…',
  'No products found.': 'រកមិនឃើញផលិតផលទេ។',
  'QUALITY. STYLE. EVERYDAY.': 'គុណភាព។ ស្ទីល។ រាល់ថ្ងៃ។',
  'Everything You Love,': 'អ្វីគ្រប់យ៉ាងដែលអ្នកស្រលាញ់',
  'All in One Place.': 'នៅកន្លែងតែមួយ។',
  'Loading…': 'កំពុងផ្ទុក…',
  'Add to cart': 'ដាក់ក្នុងកន្ត្រក',
  'Added to cart': 'បានដាក់ក្នុងកន្ត្រក',
  'Sold out': 'អស់ស្តុក',
  '{count} in stock': 'មានក្នុងស្តុក {count}',

  // Cart, checkout, orders
  'Log in to see your cart': 'ចូលគណនីដើម្បីមើលកន្ត្រករបស់អ្នក',
  'Your cart is empty.': 'កន្ត្រករបស់អ្នកទទេ។',
  Remove: 'ដកចេញ',
  Total: 'សរុប',
  'Full name': 'ឈ្មោះពេញ',
  Phone: 'លេខទូរស័ព្ទ',
  'Delivery address': 'អាសយដ្ឋានដឹកជញ្ជូន',
  'Place order': 'បញ្ជាទិញ',
  'Log in to see your orders': 'ចូលគណនីដើម្បីមើលការបញ្ជាទិញ',
  'No orders yet.': 'មិនទាន់មានការបញ្ជាទិញនៅឡើយទេ។',
  'Order #{id}': 'ការបញ្ជាទិញ #{id}',
  pending: 'រង់ចាំ',
  confirmed: 'បានបញ្ជាក់',
  shipped: 'បានផ្ញើចេញ',
  delivered: 'បានប្រគល់',
  cancelled: 'បានបោះបង់',

  // Log in
  Name: 'ឈ្មោះ',
  Email: 'អ៊ីមែល',
  'Password (8+ characters)': 'ពាក្យសម្ងាត់ (យ៉ាងតិច ៨ តួ)',
  'Create account': 'បង្កើតគណនី',
  'I already have an account': 'ខ្ញុំមានគណនីរួចហើយ',
  'Create an account': 'បង្កើតគណនីថ្មី',

  'Cannot reach the server at {url}': 'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេ {url} បានទេ',
};

/** Server messages that contain a name or a number. */
const PATTERNS: [RegExp, string][] = [
  [/^Only (\d+) left in stock$/, 'នៅសល់ក្នុងស្តុកតែ $1 ប៉ុណ្ណោះ'],
  [/^Not enough stock for (.+)$/, 'ស្តុកមិនគ្រប់គ្រាន់សម្រាប់ $1'],
];

/** Translates `text`, then fills in {placeholders}. */
export function t(text: string, values: Record<string, string | number> = {}): string {
  let found = text;
  if (lang === 'km') {
    if (Object.prototype.hasOwnProperty.call(KM, text)) found = KM[text];
    else {
      const match = PATTERNS.find(([pattern]) => pattern.test(text));
      if (match) found = text.replace(match[0], match[1]);
    }
  }
  return found.replace(/\{(\w+)\}/g, (slot, key) => String(values[key] ?? slot));
}

export const date = (value: string) => new Date(value).toLocaleDateString(lang === 'km' ? 'km-KH' : undefined);
