export type PaymentMethod =
  | 'Online Payment'
  | 'UPI QR'
  | 'UPI'
  | 'Google Pay'
  | 'PhonePe'
  | 'Paytm'
  | 'Debit / Credit Card'
  | 'Razorpay'
  | 'Cash on Delivery'
  | 'Online Gateway';

export type PaymentStatus = 'pending' | 'paid' | 'unpaid' | 'cod_pending' | 'failed';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface Product {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  piecesPerPack: number;
  weightGrams?: number;
  stock: number;
  imageUrl: string;
  category: string;
  badge?: string;
  featured: boolean;
  active: boolean;
  sortOrder?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  productId: string;
  name: string;
  subtitle: string;
  price: number;
  quantity: number;
  imageUrl: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  mobile: string;
  address: string;
  city?: string;
  state?: string;
  pinCode: string;
  items: CartItem[];
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentReference?: string;
  status: OrderStatus;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedAddress {
  id: string;
  label: string;
  recipientName: string;
  mobile: string;
  address: string;
  city?: string;
  state?: string;
  pinCode: string;
  isDefault: boolean;
}

export interface Customer {
  uid: string;
  role?: 'customer';
  name: string;
  email: string;
  mobile?: string;
  phoneVerified?: boolean;
  defaultAddress?: string;
  defaultPinCode?: string;
  savedAddresses?: SavedAddress[];
  totalOrders: number;
  totalSpent: number;
  lastOrderAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Review {
  id: string;
  userId: string;
  authorName: string;
  city: string;
  rating: number;
  comment: string;
  productName: string;
  createdAt?: unknown;
}

export interface StoreSettings {
  codEnabled: boolean;
  onlineGatewayEnabled: boolean;
  upiId: string;
  whatsappNumber: string;
  freeShippingThreshold: number;
  shippingFee: number;
  storePhone: string;
  storeEmail: string;
  storeAddress: string;
  updatedAt?: unknown;
}

export type PolicyKey = 'privacy' | 'terms' | 'shipping' | 'refund';

export type AppView = 'storefront' | 'orders' | 'admin';
