// Khmer and English. The English text is the key, so a missing translation
// shows in English. Product names and descriptions come from the database and
// are shown as they were typed.
export type Lang = 'km' | 'en';

let lang: Lang = 'km';
export const setLanguage = (next: Lang) => {
  lang = next;
};

const KM: Record<string, string> = {
  // Paying for an order
  Order: 'ការបញ្ជាទិញ',
  'Sold by {shop}': 'លក់ដោយ {shop}',
  'View order': 'មើលការបញ្ជាទិញ',
  'Pay now': 'បង់ប្រាក់ឥឡូវនេះ',
  'Pay by QR code': 'បង់ប្រាក់តាម QR កូដ',
  'Pay by bank transfer': 'បង់ប្រាក់តាមការផ្ទេរធនាគារ',
  'Scan with your banking app, enter the exact amount, then upload the receipt below.': 'ស្កេនដោយកម្មវិធីធនាគារ បញ្ចូលចំនួនប្រាក់ឱ្យត្រឹមត្រូវ រួចបញ្ចូលបង្កាន់ដៃខាងក្រោម។',
  'On this phone: save the QR code with a screenshot, then open it from your banking app.': 'លើទូរស័ព្ទនេះ៖ ថតអេក្រង់ QR កូដ រួចបើកវាពីកម្មវិធីធនាគាររបស់អ្នក។',
  Bank: 'ធនាគារ',
  'Account name': 'ឈ្មោះគណនី',
  'Account number': 'លេខគណនី',
  'Amount to transfer': 'ចំនួនប្រាក់ត្រូវផ្ទេរ',
  'Order number': 'លេខការបញ្ជាទិញ',
  'The shop has not added its bank account yet. Please contact the shop.': 'ហាងមិនទាន់បានបញ្ចូលគណនីធនាគារទេ។ សូមទាក់ទងហាង។',
  'Time left to pay: {hours} h {minutes} min': 'ពេលនៅសល់ដើម្បីបង់ប្រាក់៖ {hours} ម៉ោង {minutes} នាទី',
  'The time to pay is over. This order will be cancelled.': 'ផុតពេលបង់ប្រាក់ហើយ។ ការបញ្ជាទិញនេះនឹងត្រូវបោះបង់។',
  'Never share your bank password, PIN or OTP with anyone.': 'កុំប្រាប់ពាក្យសម្ងាត់ធនាគារ លេខ PIN ឬ OTP ដល់អ្នកណាឡើយ។',
  'Your slip is being checked. We will update this page.': 'បង្កាន់ដៃរបស់អ្នកកំពុងត្រូវបានពិនិត្យ។ ទំព័រនេះនឹងធ្វើបច្ចុប្បន្នភាព។',
  'Your slip was not accepted: {reason}': 'បង្កាន់ដៃរបស់អ្នកមិនត្រូវបានទទួលយកទេ៖ {reason}',
  'Payment received. Thank you!': 'បានទទួលប្រាក់ហើយ។ សូមអរគុណ!',
  'Choose receipt photo': 'ជ្រើសរើសរូបបង្កាន់ដៃ',
  'Send slip': 'ផ្ញើបង្កាន់ដៃ',
  'Sending…': 'កំពុងផ្ញើ…',
  'File too large': 'ឯកសារធំពេក',
  'Send a JPG, PNG or WebP photo': 'សូមផ្ញើរូបភាព JPG, PNG ឬ WebP',
  'This order can no longer be paid': 'ការបញ្ជាទិញនេះមិនអាចបង់ប្រាក់បានទៀតទេ',
  'Your slip is already being checked': 'បង្កាន់ដៃរបស់អ្នកកំពុងត្រូវបានពិនិត្យ',
  'Order not found': 'រកមិនឃើញការបញ្ជាទិញ',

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
  'Google sign-in failed': 'ការចូលដោយ Google បានបរាជ័យ',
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
  'Order {number}': 'ការបញ្ជាទិញ {number}',
  pending_payment: 'រង់ចាំការបង់ប្រាក់',
  paid: 'បានបង់ប្រាក់',
  refunded: 'បានសងប្រាក់វិញ',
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

  // Variants and addresses
  'From {price}': 'ចាប់ពី {price}',
  'Choose one': 'ជ្រើសរើសមួយ',
  '{price} each': '{price} ក្នុងមួយ',
  Subtotal: 'សរុបរង',
  Shipping: 'ថ្លៃដឹកជញ្ជូន',
  'Log in to check out': 'ចូលគណនីដើម្បីទូទាត់ប្រាក់',
  'A new address': 'អាសយដ្ឋានថ្មី',
  'Street and house number': 'ផ្លូវ និងផ្ទះលេខ',
  'Address line 2 (optional)': 'អាសយដ្ឋានបន្ថែម (មិនចាំបាច់)',
  'City or province': 'ក្រុង ឬខេត្ត',
  'Postcode (optional)': 'លេខកូដប្រៃសណីយ៍ (មិនចាំបាច់)',
  'Country code': 'លេខកូដប្រទេស',
  'Please fill in the address': 'សូមបំពេញអាសយដ្ឋានឱ្យបានគ្រប់គ្រាន់',
  'Address not found': 'រកមិនឃើញអាសយដ្ឋាន',

  'Cannot reach the server at {url}': 'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេ {url} បានទេ',
};

/** Server messages that contain a name or a number. */
const PATTERNS: [RegExp, string][] = [
  [/^Only (\d+) left in stock$/, 'នៅសល់ក្នុងស្តុកតែ $1 ប៉ុណ្ណោះ'],
  [/^Not enough stock for (.+)$/, 'ស្តុកមិនគ្រប់គ្រាន់សម្រាប់ $1'],
];

/** English for the words the API sends. */
const EN: Record<string, string> = {
  pending_payment: 'Awaiting payment',
  paid: 'Paid',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

/** Translates `text`, then fills in {placeholders}. */
export function t(text: string, values: Record<string, string | number> = {}): string {
  let found = text;
  if (lang === 'en' && Object.prototype.hasOwnProperty.call(EN, text)) found = EN[text];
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
