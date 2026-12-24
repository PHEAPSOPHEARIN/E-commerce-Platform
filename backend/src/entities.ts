// The database design: 14 tables, money in whole cents, UUID ids.
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

export const ORDER_STATUSES = ['pending_payment', 'paid', 'shipped', 'delivered', 'cancelled', 'refunded'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const PRODUCT_STATUSES = ['draft', 'active', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export type Role = 'customer' | 'shop' | 'admin' | 'master';
/** Who may use the admin dashboard. Only a master changes roles. */
export const isStaff = (role?: Role) => role === 'admin' || role === 'master';
export type ShopStatus = 'pending' | 'approved' | 'rejected';
export type PaymentStatus = 'pending' | 'submitted' | 'succeeded' | 'failed' | 'refunded';

/** A copy of the delivery address, kept on the order. */
export interface ShippingAddress {
  recipient: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  postcode: string | null;
  country: string;
}

const Id = () => PrimaryGeneratedColumn('uuid');
const Uuid = () => Column({ type: 'uuid' });
const Text = () => Column({ type: 'text' });
const OptionalText = () => Column({ type: 'text', nullable: true });
const Int = () => Column({ type: 'int' });
const Money = (name: string) => Column({ type: 'int', name });
const Created = () => CreateDateColumn({ type: 'timestamptz' });
const Updated = () => UpdateDateColumn({ type: 'timestamptz' });

/** A foreign key: `column` points to the `id` of `target`. */
function BelongsTo(target: () => Function, column: string, onDelete?: 'CASCADE'): PropertyDecorator {
  return (object, key) => {
    ManyToOne(target as () => any, { onDelete })(object, key);
    JoinColumn({ name: column })(object, key);
  };
}

// ---------- Users and login ----------

@Entity('users')
@Check(`"email" = lower("email")`)
@Check(`"role" IN ('customer', 'shop', 'admin', 'master')`)
export class User {
  @Id() id: string;
  @Column({ type: 'text', unique: true }) email: string;
  @Column({ type: 'text', select: false }) passwordHash: string;
  @Text() name: string;
  /** Set once the person has signed in with Google. */
  @Column({ type: 'text', nullable: true, unique: true, select: false }) googleId: string | null;
  @Column({ type: 'text', default: 'customer' }) role: Role;
  /** A blocked account cannot log in. */
  @Column({ default: false }) blocked: boolean;
  @Created() createdAt: Date;
  @Updated() updatedAt: Date;
}

/** Login sessions and password resets. Only a hash of the token is stored. */
@Entity('auth_tokens')
@Check(`"kind" IN ('session', 'password_reset')`)
export class AuthToken {
  @Id() id: string;
  @Uuid() userId: string;
  @Column({ type: 'text' }) kind: 'session' | 'password_reset';
  @Column({ type: 'text', unique: true }) tokenHash: string;
  @Column({ type: 'timestamptz' }) expiresAt: Date;
  @Created() createdAt: Date;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
}

@Entity('addresses')
export class Address {
  @Id() id: string;
  @Uuid() userId: string;
  @Text() recipient: string;
  @Text() phone: string;
  @Text() line1: string;
  @OptionalText() line2: string | null;
  @Text() city: string;
  @OptionalText() postcode: string | null;
  @Column({ type: 'char', length: 2 }) country: string;
  @Created() createdAt: Date;
  @Updated() updatedAt: Date;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
}

// ---------- Shops ----------

/** A customer's request to open a shop. After a rejection they may send a new one. */
@Entity('shop_applications')
@Check(`"status" IN ('pending', 'approved', 'rejected')`)
// One waiting or approved application for each customer, and for each shop name.
@Index(['userId'], { unique: true, where: `"status" <> 'rejected'` })
@Index(['nameKey'], { unique: true, where: `"status" <> 'rejected'` })
export class ShopApplication {
  @Id() id: string;
  @Uuid() userId: string;
  @Text() shopName: string;
  /** The name in lower case, so "My Shop" and "my shop" count as the same. */
  @Column({ type: 'text', select: false }) nameKey: string;
  @Text() phone: string;
  @Text() address: string;
  @Text() description: string;
  /** The photo of the shop's payment QR code. Customers pay to this. */
  @OptionalText() qrKey: string | null;
  @Column({ type: 'text', default: 'pending' }) status: ShopStatus;
  @OptionalText() rejectReason: string | null;
  @Column({ type: 'uuid', nullable: true }) reviewedBy: string | null;
  @Column({ type: 'timestamptz', nullable: true }) reviewedAt: Date | null;
  @Created() createdAt: Date;
  @Updated() updatedAt: Date;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
}

// ---------- Products ----------

@Entity('categories')
export class Category {
  @Id() id: string;
  @Text() name: string;
  @Column({ type: 'text', unique: true }) slug: string;
  @Column({ type: 'uuid', nullable: true }) parentId: string | null;
  @BelongsTo(() => Category, 'parent_id') parent: Category | null;
}

@Entity('products')
@Check(`"status" IN ('draft', 'active', 'archived')`)
export class Product {
  @Id() id: string;
  @Uuid() categoryId: string;
  /** Null for the website's own products. */
  @Column({ type: 'uuid', nullable: true }) shopId: string | null;
  @BelongsTo(() => ShopApplication, 'shop_id') shop: ShopApplication | null;
  @Text() name: string;
  @Column({ type: 'text', unique: true }) slug: string;
  @Text() description: string;
  @Column({ type: 'text', default: 'draft' }) status: ProductStatus;
  @Created() createdAt: Date;
  @Updated() updatedAt: Date;
  @BelongsTo(() => Category, 'category_id') category: Category;
  @OneToMany(() => ProductImage, (image) => image.product) images: ProductImage[];
  @OneToMany(() => ProductVariant, (variant) => variant.product) variants: ProductVariant[];
}

@Entity('product_images')
export class ProductImage {
  @Id() id: string;
  @Uuid() productId: string;
  @Text() url: string;
  @Text() altText: string;
  @Int() position: number;

  @ManyToOne(() => Product, (product) => product.images, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;
}

/** What is actually sold: one size and color with its own price and stock. */
@Entity('product_variants')
@Check(`"price" >= 0`)
@Check(`"stock" >= 0`)
export class ProductVariant {
  @Id() id: string;
  @Uuid() productId: string;
  @Column({ type: 'text', unique: true }) sku: string;
  @Column({ type: 'json' }) options: Record<string, string>;
  @Money('price') priceCents: number;
  @Int() stock: number;
  @Updated() updatedAt: Date;

  @ManyToOne(() => Product, (product) => product.variants, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;
}

// ---------- Cart ----------

/** Belongs to a customer or to a guest, never both. */
@Entity('carts')
@Check(`("user_id" IS NULL) <> ("token_hash" IS NULL)`)
export class Cart {
  @Id() id: string;
  @Column({ type: 'uuid', nullable: true, unique: true }) userId: string | null;
  @Column({ type: 'text', nullable: true, unique: true }) tokenHash: string | null;
  @Created() createdAt: Date;
  @Updated() updatedAt: Date;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User | null;
}

@Entity('cart_items')
@Unique(['cartId', 'variantId'])
@Check(`"quantity" >= 1`)
export class CartItem {
  @Id() id: string;
  @Uuid() cartId: string;
  @Uuid() variantId: string;
  @Int() quantity: number;
  @BelongsTo(() => Cart, 'cart_id', 'CASCADE') cart: Cart;
  @BelongsTo(() => ProductVariant, 'variant_id', 'CASCADE') variant: ProductVariant;
}

// ---------- Orders and payment ----------

@Entity('orders')
@Check(`"status" IN ('pending_payment', 'paid', 'shipped', 'delivered', 'cancelled', 'refunded')`)
export class Order {
  @Id() id: string;
  @Column({ type: 'text', unique: true }) number: string;
  @Uuid() userId: string;
  /** The shop that is paid and sends the goods. Null for the website's own. */
  @Column({ type: 'uuid', nullable: true }) shopId: string | null;
  @BelongsTo(() => ShopApplication, 'shop_id') shop: ShopApplication | null;
  /** Sent by the app with each checkout, so a repeated request makes no second order. */
  @Column({ type: 'text', unique: true }) requestKey: string;
  @Column({ type: 'text', default: 'pending_payment' }) status: OrderStatus;
  @Column({ type: 'char', length: 3 }) currency: string;
  @Money('subtotal') subtotalCents: number;
  @Money('shipping') shippingCents: number;
  @Money('total') totalCents: number;
  @Column({ type: 'json' }) shippingAddress: ShippingAddress;
  /** Money was received that has to be given back. */
  @Column({ default: false }) needsRefund: boolean;
  /** An unpaid order is cancelled after this time. */
  @Column({ type: 'timestamptz', nullable: true }) expiresAt: Date | null;
  @Created() createdAt: Date;
  @Updated() updatedAt: Date;
  @BelongsTo(() => User, 'user_id') user: User;
  @OneToMany(() => OrderItem, (item) => item.order) items: OrderItem[];
}

/** Name, options and price are copied at purchase time. */
@Entity('order_items')
@Unique(['orderId', 'variantId'])
@Check(`"quantity" >= 1`)
export class OrderItem {
  @Id() id: string;
  @Uuid() orderId: string;
  @Uuid() variantId: string;
  @Text() productName: string;
  @Column({ type: 'json' }) options: Record<string, string>;
  @Money('unit_price') unitPriceCents: number;
  @Int() quantity: number;

  @ManyToOne(() => Order, (order) => order.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @BelongsTo(() => ProductVariant, 'variant_id') variant: ProductVariant;
}

@Entity('payments')
@Unique(['provider', 'providerRef'])
@Check(`"amount" >= 1`)
@Check(`"status" IN ('pending', 'submitted', 'succeeded', 'failed', 'refunded')`)
export class Payment {
  @Id() id: string;
  @Uuid() orderId: string;
  @Text() provider: string;
  @OptionalText() providerRef: string | null;
  @Column({ type: 'text' }) status: PaymentStatus;
  @Money('amount') amountCents: number;
  // Only for bank transfers: the photo of the slip and the admin's answer.
  @OptionalText() slipKey: string | null;
  @Column({ type: 'timestamptz', nullable: true }) submittedAt: Date | null;
  @OptionalText() rejectReason: string | null;
  @Column({ type: 'uuid', nullable: true }) reviewedBy: string | null;
  @Column({ type: 'timestamptz', nullable: true }) reviewedAt: Date | null;
  @Created() createdAt: Date;
  @Updated() updatedAt: Date;
  @BelongsTo(() => Order, 'order_id', 'CASCADE') order: Order;
}

/** Payment messages already handled, so a repeated one does nothing. */
@Entity('webhook_events')
@Unique(['provider', 'eventId'])
export class WebhookEvent {
  @Id() id: string;
  @Text() provider: string;
  @Text() eventId: string;
  @CreateDateColumn({ type: 'timestamptz' }) receivedAt: Date;
}

export const ENTITIES = [
  User, AuthToken, Address, ShopApplication,
  Category, Product, ProductImage, ProductVariant,
  Cart, CartItem,
  Order, OrderItem, Payment, WebhookEvent,
];
