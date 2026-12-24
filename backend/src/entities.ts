// The ShopKH database. Tables are listed in the order they are seeded, so each
// one only points to tables above it (cart_items, which is extra, comes last).
import { randomUUID } from 'node:crypto';
import {
  BeforeInsert,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  Unique,
  ValueTransformer,
} from 'typeorm';

export const ORDER_STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type AppliesTo = 'all' | 'category' | 'brand' | 'specific_products';

// The database holds money as decimals (999.00). The code works in whole cents
// (99900) so sums never have rounding errors.
const cents: ValueTransformer = {
  to: (value) => (typeof value === 'number' ? (value / 100).toFixed(2) : value),
  from: (value) => (value === null ? null : Math.round(Number(value) * 100)),
};
const decimal: ValueTransformer = {
  to: (value) => value,
  from: (value) => (value === null ? null : Number(value)),
};
const Money = (name: string, options: { nullable?: boolean; default?: number } = {}) =>
  Column({ type: 'decimal', precision: 12, scale: 2, transformer: cents, name, ...options });
const Decimal = () => Column({ type: 'decimal', precision: 10, scale: 2, transformer: decimal });
const Text = (length = 255) => Column({ type: 'varchar', length, nullable: true });
const Int = () => Column({ type: 'int' });
const OptionalInt = () => Column({ type: 'int', nullable: true });
const Flag = (value: boolean) => Column({ default: value });
const OptionalDate = () => Column({ type: Date, nullable: true });

/** A foreign key: `column` points to the `id` of `target`. */
function BelongsTo(target: () => Function, column: string, onDelete?: 'CASCADE' | 'SET NULL'): PropertyDecorator {
  return (object, key) => {
    ManyToOne(target as () => any, { onDelete })(object, key);
    JoinColumn({ name: column })(object, key);
  };
}

abstract class Base {
  @PrimaryGeneratedColumn()
  id: number;
}

// ---------- Auth and users ----------

@Entity('roles')
export class Role extends Base {
  @Column({ type: 'varchar', length: 36, unique: true })
  uuid: string;

  @Column({ type: 'varchar', length: 50, unique: true })
  name: string;

  @Column({ type: 'varchar', length: 100 })
  displayName: string;

  @Flag(true)
  isActive: boolean;

  @OneToMany(() => PermissionRole, (grant) => grant.role)
  grants: PermissionRole[];

  @BeforeInsert()
  addUuid() {
    this.uuid ??= randomUUID();
  }
}

@Entity('permissions')
export class Permission extends Base {
  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @Column()
  displayName: string;

  @Column({ type: 'varchar', length: 50 })
  group: string;
}

@Entity('permission_role')
@Unique(['permissionId', 'roleId'])
export class PermissionRole extends Base {
  @Int() permissionId: number;
  @Int() roleId: number;
  @BelongsTo(() => Permission, 'permission_id', 'CASCADE') permission: Permission;
  @BelongsTo(() => Role, 'role_id', 'CASCADE') role: Role;
}

@Entity('users')
export class User extends Base {
  @Column({ type: 'varchar', length: 36, unique: true })
  uuid: string;

  @Column({ unique: true })
  email: string;

  @Column({ type: 'varchar', length: 100 })
  firstName: string;

  @Column({ type: 'varchar', length: 100, default: '' })
  lastName: string;

  @Column({ select: false })
  passwordHash: string;

  @Flag(false)
  isVerified: boolean;

  @Flag(true)
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @BeforeInsert()
  addUuid() {
    this.uuid ??= randomUUID();
  }
}

@Entity('role_user')
@Unique(['userId', 'roleId'])
export class RoleUser extends Base {
  @Int() userId: number;
  @Int() roleId: number;
  @OptionalInt() assignedBy: number | null;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
  @BelongsTo(() => Role, 'role_id', 'CASCADE') role: Role;
  @BelongsTo(() => User, 'assigned_by', 'SET NULL') assigner: User;
}

@Entity('user_addresses')
export class UserAddress extends Base {
  @Int() userId: number;
  @Text(50) label: string | null;
  @Column() recipient: string;
  @Text(30) phone: string | null;
  @Column({ type: 'varchar', length: 500 }) street: string;
  @Text(100) city: string | null;
  @Text(100) country: string | null;
  @Flag(false) isDefault: boolean;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
}

// ---------- Catalog ----------

@Entity('brands')
export class Brand extends Base {
  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @Column({ type: 'varchar', length: 120, unique: true })
  slug: string;

  @Text(100) countryOfOrigin: string | null;
  @Flag(false) isFeatured: boolean;
}

/** A tree: Electronics > Phones > Smartphones. */
@Entity('categories')
export class Category extends Base {
  @OptionalInt() parentId: number | null;

  @Column({ type: 'int', default: 1 })
  level: number;

  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @Column({ type: 'varchar', length: 120, unique: true })
  slug: string;

  @BelongsTo(() => Category, 'parent_id') parent: Category;
}

@Entity('vendors')
export class Vendor extends Base {
  @Column({ type: 'int', unique: true })
  userId: number;

  @Column() storeName: string;

  @Column({ unique: true })
  slug: string;

  /** Percent the platform keeps. */
  @Decimal() commission: number;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: string;

  @OneToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User;
}

@Entity('specification_groups')
export class SpecificationGroup extends Base {
  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @Int() sortOrder: number;
}

@Entity('products')
export class Product extends Base {
  /** Empty for products the platform sells itself. */
  @OptionalInt() vendorId: number | null;
  @Int() categoryId: number;
  @OptionalInt() brandId: number | null;

  @Column() name: string;

  @Column({ unique: true })
  slug: string;

  @Column({ type: 'text' })
  description: string;

  @Money('price') priceCents: number;
  @Money('compare_price', { nullable: true }) comparePriceCents: number | null;
  /** What the shop paid. Never send this to the apps. */
  @Money('cost_price', { nullable: true }) costPriceCents: number | null;

  @Column({ type: 'int', default: 0 })
  stockQty: number;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: string;

  @CreateDateColumn()
  createdAt: Date;

  // Deleted products are hidden, not removed, so old orders stay intact.
  @DeleteDateColumn()
  deletedAt: Date | null;

  @BelongsTo(() => Vendor, 'vendor_id') vendor: Vendor;
  @BelongsTo(() => Category, 'category_id') category: Category;
  @BelongsTo(() => Brand, 'brand_id') brand: Brand | null;

  @OneToMany(() => ProductImage, (image) => image.product)
  images: ProductImage[];
}

@Entity('product_images')
export class ProductImage extends Base {
  @Int() productId: number;
  @Column({ type: 'varchar', length: 1000 }) url: string;
  @Flag(false) isPrimary: boolean;
  @Column({ type: 'int', default: 0 }) sortOrder: number;

  @ManyToOne(() => Product, (product) => product.images, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;
}

@Entity('variant_option_types')
export class VariantOptionType extends Base {
  @Int() productId: number;
  @Column({ type: 'varchar', length: 50 }) name: string;
  @Column({ type: 'varchar', length: 100 }) displayName: string;
  @BelongsTo(() => Product, 'product_id', 'CASCADE') product: Product;
}

@Entity('variant_option_values')
export class VariantOptionValue extends Base {
  @Int() optionTypeId: number;
  @Column({ type: 'varchar', length: 50 }) value: string;
  @Column({ type: 'varchar', length: 100 }) label: string;
  @Text(9) colorHex: string | null;
  @BelongsTo(() => VariantOptionType, 'option_type_id', 'CASCADE') optionType: VariantOptionType;
}

@Entity('product_variants')
export class ProductVariant extends Base {
  @Int() productId: number;

  @Column({ type: 'varchar', length: 100, unique: true })
  sku: string;

  @Column() name: string;
  @Money('price') priceCents: number;
  @Int() stockQty: number;
  @BelongsTo(() => Product, 'product_id', 'CASCADE') product: Product;
}

@Entity('product_variant_options')
@Unique(['variantId', 'optionValueId'])
export class ProductVariantOption extends Base {
  @Int() variantId: number;
  @Int() optionValueId: number;
  @BelongsTo(() => ProductVariant, 'variant_id', 'CASCADE') variant: ProductVariant;
  @BelongsTo(() => VariantOptionValue, 'option_value_id', 'CASCADE') optionValue: VariantOptionValue;
}

@Entity('product_attributes')
export class ProductAttribute extends Base {
  @Int() productId: number;
  @Column({ type: 'varchar', length: 100 }) attrKey: string;
  @Column({ type: 'varchar', length: 500 }) attrValue: string;
  @BelongsTo(() => Product, 'product_id', 'CASCADE') product: Product;
}

@Entity('product_specifications')
export class ProductSpecification extends Base {
  @Int() productId: number;
  @Int() groupId: number;
  @Column({ type: 'varchar', length: 100 }) specKey: string;
  @Column({ type: 'varchar', length: 500 }) value: string;
  @Text(20) unit: string | null;
  @Column({ type: 'varchar', length: 20 }) valueType: string;
  @Flag(false) isHighlighted: boolean;
  @BelongsTo(() => Product, 'product_id', 'CASCADE') product: Product;
  @BelongsTo(() => SpecificationGroup, 'group_id') group: SpecificationGroup;
}

// ---------- Marketing ----------

@Entity('features')
export class Feature extends Base {
  /** 'flag' or 'highlight' */
  @Column({ type: 'varchar', length: 20 }) type: string;

  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @Column() displayName: string;
  @Flag(true) isEnabled: boolean;
}

@Entity('feature_product')
@Unique(['featureId', 'productId'])
export class FeatureProduct extends Base {
  @Int() featureId: number;
  @Int() productId: number;
  @Column({ type: 'int', default: 0 }) sortOrder: number;
  @BelongsTo(() => Feature, 'feature_id', 'CASCADE') feature: Feature;
  @BelongsTo(() => Product, 'product_id', 'CASCADE') product: Product;
}

@Entity('coupons')
export class Coupon extends Base {
  @OptionalInt() vendorId: number | null;

  @Column({ type: 'varchar', length: 50, unique: true })
  code: string;

  /** 'percentage' or 'fixed' */
  @Column({ type: 'varchar', length: 20 }) discountType: string;
  @Decimal() discountValue: number;
  @Money('min_order_amount', { nullable: true }) minOrderCents: number | null;
  @Flag(true) isActive: boolean;
  @BelongsTo(() => Vendor, 'vendor_id', 'CASCADE') vendor: Vendor;
}

/** A discount applied automatically. */
@Entity('promotions')
export class Promotion extends Base {
  @OptionalInt() vendorId: number | null;
  @OptionalInt() createdBy: number | null;
  @OptionalInt() categoryId: number | null;
  @OptionalInt() brandId: number | null;

  @Column() name: string;

  @Column({ type: 'varchar', length: 20, default: 'percentage' })
  type: string;

  @Decimal() discountValue: number;

  @Column({ type: 'varchar', length: 30, default: 'all' })
  appliesTo: AppliesTo;

  @OptionalDate() startsAt: Date | null;
  @OptionalDate() endsAt: Date | null;
  @Flag(true) isActive: boolean;
  @Column({ type: 'int', default: 0 }) priority: number;

  @BelongsTo(() => Vendor, 'vendor_id', 'CASCADE') vendor: Vendor;
  @BelongsTo(() => User, 'created_by', 'SET NULL') creator: User;
  @BelongsTo(() => Category, 'category_id') category: Category | null;
  @BelongsTo(() => Brand, 'brand_id') brand: Brand | null;

  @OneToMany(() => PromotionProduct, (row) => row.promotion)
  products: PromotionProduct[];
}

@Entity('promotion_product')
@Unique(['promotionId', 'productId'])
export class PromotionProduct extends Base {
  @Int() promotionId: number;
  @Int() productId: number;

  @ManyToOne(() => Promotion, (promotion) => promotion.products, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'promotion_id' })
  promotion: Promotion;

  @BelongsTo(() => Product, 'product_id', 'CASCADE') product: Product;
}

// ---------- Orders ----------

@Entity('orders')
export class Order extends Base {
  @Int() userId: number;
  @Int() addressId: number;
  @OptionalInt() couponId: number | null;

  @Column({ type: 'varchar', length: 30, unique: true })
  orderNo: string;

  @Money('subtotal') subtotalCents: number;
  @Money('discount_amount', { default: 0 }) discountCents: number;
  @Money('shipping_fee', { default: 0 }) shippingFeeCents: number;
  @Money('tax_amount', { default: 0 }) taxCents: number;
  @Money('total') totalCents: number;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: OrderStatus;

  @Column({ type: 'varchar', length: 20, default: 'unpaid' })
  paymentStatus: string;

  @CreateDateColumn()
  createdAt: Date;

  @BelongsTo(() => User, 'user_id') user: User;
  @BelongsTo(() => UserAddress, 'address_id') address: UserAddress;
  @BelongsTo(() => Coupon, 'coupon_id', 'SET NULL') coupon: Coupon;

  @OneToMany(() => OrderItem, (item) => item.order, { cascade: ['insert'] })
  items: OrderItem[];
}

/** Names and prices are copied at checkout so later edits do not change history. */
@Entity('order_items')
export class OrderItem extends Base {
  @Int() orderId: number;
  @Int() productId: number;
  @OptionalInt() variantId: number | null;
  @OptionalInt() vendorId: number | null;
  @Column() productName: string;
  @Text() variantName: string | null;
  @Money('unit_price') unitPriceCents: number;
  @Int() quantity: number;
  @Money('subtotal') subtotalCents: number;

  @ManyToOne(() => Order, (order) => order.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @BelongsTo(() => Product, 'product_id') product: Product;
  @BelongsTo(() => ProductVariant, 'variant_id', 'SET NULL') variant: ProductVariant;
  @BelongsTo(() => Vendor, 'vendor_id') vendor: Vendor;
}

@Entity('payments')
export class Payment extends Base {
  @Int() orderId: number;
  @Column({ type: 'varchar', length: 30 }) method: string;
  @Text(30) gateway: string | null;
  @Text() gatewayPaymentId: string | null;
  @Money('amount') amountCents: number;
  @Column({ type: 'varchar', length: 20, default: 'pending' }) status: string;
  @OptionalDate() paidAt: Date | null;
  @BelongsTo(() => Order, 'order_id', 'CASCADE') order: Order;
}

@Entity('shipments')
export class Shipment extends Base {
  @Int() orderId: number;
  @Column({ type: 'varchar', length: 100 }) carrier: string;
  @Text(100) trackingNo: string | null;
  @Column({ type: 'varchar', length: 20 }) status: string;
  @OptionalDate() shippedAt: Date | null;
  @BelongsTo(() => Order, 'order_id', 'CASCADE') order: Order;
}

// ---------- Social ----------

@Entity('reviews')
@Unique(['userId', 'productId'])
export class Review extends Base {
  @Int() productId: number;
  @Int() userId: number;
  @OptionalInt() orderId: number | null;
  @Int() rating: number;
  @Text() title: string | null;
  @Flag(false) isVerified: boolean;
  @Flag(false) isApproved: boolean;
  @BelongsTo(() => Product, 'product_id', 'CASCADE') product: Product;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
  @BelongsTo(() => Order, 'order_id', 'SET NULL') order: Order;
}

@Entity('wishlists')
@Unique(['userId', 'productId'])
export class Wishlist extends Base {
  @Int() userId: number;
  @Int() productId: number;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
  @BelongsTo(() => Product, 'product_id', 'CASCADE') product: Product;
}

/** Can point to a product, vendor or category, so favorableId has no foreign key. */
@Entity('favorites')
@Unique(['userId', 'favorableType', 'favorableId'])
export class Favorite extends Base {
  @Int() userId: number;
  @Column({ type: 'varchar', length: 30 }) favorableType: 'product' | 'vendor' | 'category';
  @Int() favorableId: number;
  @Text(100) collection: string | null;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
}

@Entity('ratings')
export class Rating extends Base {
  @Int() userId: number;
  @Column({ type: 'varchar', length: 30 }) ratableType: 'product' | 'vendor';
  @Int() ratableId: number;
  @Int() score: number;
  @Text(30) context: string | null;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
}

@Entity('notifications')
export class Notification extends Base {
  @Int() userId: number;
  @Column({ type: 'varchar', length: 50 }) type: string;
  @Column() title: string;
  @Flag(false) isRead: boolean;
  @CreateDateColumn() createdAt: Date;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
}

@Entity('feedbacks')
export class Feedback extends Base {
  @Int() userId: number;
  @Column({ type: 'varchar', length: 30 }) type: string;
  @Column() subject: string;
  @Column({ type: 'varchar', length: 20, default: 'open' }) status: string;
  @Column({ type: 'int', default: 1 }) priority: number;
  @CreateDateColumn() createdAt: Date;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
}

// ---------- Extra: not in the design, but the apps need a saved cart ----------

@Entity('cart_items')
export class CartItem {
  @PrimaryColumn()
  userId: number;

  @PrimaryColumn()
  productId: number;

  @Int() quantity: number;
  @BelongsTo(() => User, 'user_id', 'CASCADE') user: User;
  @BelongsTo(() => Product, 'product_id', 'CASCADE') product: Product;
}

export const ENTITIES = [
  Role, Permission, PermissionRole, User, RoleUser, UserAddress,
  Brand, Category, Vendor, SpecificationGroup, Product, ProductImage,
  VariantOptionType, VariantOptionValue, ProductVariant, ProductVariantOption,
  ProductAttribute, ProductSpecification,
  Feature, FeatureProduct, Coupon, Promotion, PromotionProduct,
  Order, OrderItem, Payment, Shipment,
  Review, Wishlist, Favorite, Rating, Notification, Feedback,
  CartItem,
];
