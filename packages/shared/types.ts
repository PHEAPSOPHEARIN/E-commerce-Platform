// Types shared by web, admin and mobile. Import with `import type` only:
// these are erased at build time, so no app needs to bundle this folder.

export type Role = 'customer' | 'staff' | 'admin';

export type Permission = 'products' | 'categories' | 'brands' | 'promotions' | 'orders';

export interface AccessRole {
  id: number;
  name: string;
  permissions: Permission[];
}

/** A category or a brand. */
export interface Named {
  id: number;
  name: string;
  productCount: number;
}

export interface Promotion {
  id: number;
  name: string;
  percent: number;
  category: string | null;
  brand: string | null;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  appliesTo: 'all' | 'category' | 'brand' | 'specific_products';
  /** How many products were hand-picked, for 'specific_products'. */
  productCount: number;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
  staffRole?: AccessRole | null;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Product {
  id: number;
  name: string;
  description: string;
  category: string;
  brand: string | null;
  /** Set while a promotion is running. */
  salePriceCents: number | null;
  priceCents: number;
  stock: number;
  imageUrl: string | null;
  createdAt: string;
}

/** Sales from orders that were not cancelled. Months are "YYYY-MM" in UTC. */
export interface ProductSales {
  products: { productId: number; units: number; revenueCents: number }[];
  months: { month: string; units: number; revenueCents: number }[];
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CartItem {
  productId: number;
  quantity: number;
  product: Product;
}

export interface Cart {
  items: CartItem[];
  totalCents: number;
}

export interface OrderItem {
  id: number;
  productId: number;
  name: string;
  priceCents: number;
  quantity: number;
}

export interface Order {
  id: number;
  orderNo: string;
  status: OrderStatus;
  paymentStatus: string;
  subtotalCents: number;
  discountCents: number;
  shippingFeeCents: number;
  taxCents: number;
  totalCents: number;
  shippingName: string;
  phone: string;
  address: string;
  createdAt: string;
  items: OrderItem[];
  user?: User;
}

export interface Stats {
  products: number;
  orders: number;
  customers: number;
  revenueCents: number;
}
