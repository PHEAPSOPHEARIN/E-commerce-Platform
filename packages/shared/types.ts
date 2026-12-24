// Types shared by web, admin and mobile. Import with `import type` only:
// these are erased at build time, so no app needs to bundle this folder.
// Ids are UUIDs and money is in whole cents.

export type Role = 'customer' | 'shop' | 'admin' | 'master';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** A blocked account cannot log in. */
  blocked: boolean;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  /** Active products in this category and its sub-categories. */
  productCount: number;
}

export type ProductStatus = 'draft' | 'active' | 'archived';

export interface Variant {
  id: string;
  sku: string;
  /** For example {"size": "M", "color": "White"}. */
  options: Record<string, string>;
  priceCents: number;
  stock: number;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  categoryId: string;
  category: string;
  /** Null for the website's own products. */
  shopName: string | null;
  status: ProductStatus;
  /** The cheapest variant. */
  priceCents: number;
  maxPriceCents: number;
  /** All variants together. */
  stock: number;
  imageUrl: string | null;
  /** `url` is what was typed; `src` is what to show, or null if the file is missing. */
  images: { url: string; src: string | null; altText: string }[];
  variants: Variant[];
  createdAt: string;
}

/** Sales from paid orders. Months are "YYYY-MM" in UTC. */
export interface ProductSales {
  products: { productId: string; units: number; revenueCents: number }[];
  months: { month: string; units: number; revenueCents: number }[];
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CartItem {
  variantId: string;
  quantity: number;
  productId: string;
  shopName: string | null;
  name: string;
  options: Record<string, string>;
  priceCents: number;
  stock: number;
  imageUrl: string | null;
}

export interface Cart {
  items: CartItem[];
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  /** Sent once, when a guest's cart is created. */
  cartToken?: string;
}

export interface ShippingAddress {
  recipient: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  postcode: string | null;
  /** Two letters, such as KH. */
  country: string;
}

export interface Address extends ShippingAddress {
  id: string;
}

export type OrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refunded';

export interface OrderItem {
  id: string;
  variantId: string;
  name: string;
  options: Record<string, string>;
  priceCents: number;
  quantity: number;
}

export interface Order {
  id: string;
  number: string;
  status: OrderStatus;
  /** What an admin may change the status to. */
  nextStatuses: OrderStatus[];
  currency: string;
  /** The shop that is paid and sends the goods. Null for the website's own. */
  shopName: string | null;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  shippingAddress: ShippingAddress;
  needsRefund: boolean;
  /** An unpaid order is cancelled after this time. */
  expiresAt: string | null;
  createdAt: string;
  items: OrderItem[];
  user?: User;
}

export type SlipStatus = 'submitted' | 'succeeded' | 'failed' | 'refunded';

/** POST /orders: the first order, and the numbers of all of them (one for each shop). */
export interface PlacedOrder extends Order {
  orderNumbers: string[];
}

/** GET /my-shop */
export interface MyShop {
  id: string;
  shopName: string;
  qrUrl: string | null;
}

/** GET /my-shop/orders */
export interface ShopOrder extends Order {
  /** A payment slip waiting for the shop's answer. */
  slip: { id: string; url: string } | null;
}

/** GET /orders/:number, the page where a customer pays. */
export interface OrderToPay extends Order {
  /** The website's account, for its own orders. Null for a shop's order. */
  bank: { name: string; accountName: string; accountNumber: string } | null;
  /** The QR code to pay to. */
  qrUrl: string | null;
  /** The newest slip. `url` works for a few minutes. */
  slip: { status: SlipStatus; submittedAt: string; rejectReason: string | null; url: string } | null;
}

/** GET /admin/payments */
export interface SlipPayment {
  id: string;
  status: SlipStatus;
  amountCents: number;
  submittedAt: string;
  rejectReason: string | null;
  bankReference: string | null;
  slipUrl: string;
  order: { number: string; status: OrderStatus; totalCents: number; customer: string; phone: string };
}

export type ShopStatus = 'pending' | 'approved' | 'rejected';

/** A customer's request to open a shop. */
export interface ShopApplication {
  id: string;
  shopName: string;
  phone: string;
  address: string;
  description: string;
  status: ShopStatus;
  rejectReason: string | null;
  createdAt: string;
}

/** GET /admin/shop-applications */
export interface ShopApplicationToReview extends ShopApplication {
  applicant: { name: string; email: string };
}

export interface Stats {
  products: number;
  orders: number;
  customers: number;
  /** Paid orders of the website's own products. */
  revenueCents: number;
  /** Paid orders that shops received the money for. */
  shopSalesCents: number;
}
