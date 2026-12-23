// Types shared by web, admin and mobile. Import with `import type` only:
// these are erased at build time, so no app needs to bundle this folder.

export type Role = 'customer' | 'admin';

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
  priceCents: number;
  stock: number;
  imageUrl: string | null;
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
  status: OrderStatus;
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
