import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type Role = 'customer' | 'admin';

export const ORDER_STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  email: string;

  @Column()
  name: string;

  @Column({ select: false })
  passwordHash: string;

  @Column({ type: 'varchar', length: 20, default: 'customer' })
  role: Role;

  @CreateDateColumn()
  createdAt: Date;
}

// Money is stored as whole cents to avoid rounding errors.
@Entity('products')
export class Product {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ type: 'text' })
  description: string;

  @Column()
  category: string;

  @Column({ type: 'int' })
  priceCents: number;

  @Column({ type: 'int', default: 0 })
  stock: number;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  imageUrl: string | null;

  @CreateDateColumn()
  createdAt: Date;

  // Deleted products are hidden, not removed, so old orders stay intact.
  @DeleteDateColumn()
  deletedAt: Date | null;
}

@Entity('cart_items')
export class CartItem {
  @PrimaryColumn()
  userId: number;

  @PrimaryColumn()
  productId: number;

  @Column({ type: 'int' })
  quantity: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ManyToOne(() => Product, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'productId' })
  product: Product;
}

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  userId: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: OrderStatus;

  @Column({ type: 'int' })
  totalCents: number;

  @Column()
  shippingName: string;

  @Column()
  phone: string;

  @Column({ type: 'varchar', length: 500 })
  address: string;

  @CreateDateColumn()
  createdAt: Date;

  @OneToMany(() => OrderItem, (item) => item.order, { cascade: ['insert'] })
  items: OrderItem[];
}

@Entity('order_items')
export class OrderItem {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Order, (order) => order.items, { onDelete: 'CASCADE' })
  order: Order;

  @Column()
  productId: number;

  // Name and price are copied at checkout so later edits do not change history.
  @Column()
  name: string;

  @Column({ type: 'int' })
  priceCents: number;

  @Column({ type: 'int' })
  quantity: number;
}
