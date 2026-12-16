import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {User} from 'firebase/auth';
import {DEFAULT_PRODUCTS, DEFAULT_STORE_SETTINGS} from '../data/defaultCatalog';
import {
  auth,
  db,
  extractIndianMobile10,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  CartItem,
  Customer,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  Review,
  SavedAddress,
  StoreSettings,
} from '../types';

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

function sanitizeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  return cleaned || `item-${Date.now()}`;
}

function normalizeProductMedia(p: Product): Product {
  if (p.imageUrl && p.imageUrl.startsWith('/src/assets/images/')) {
    const isBade = p.id.includes('bade') || p.name.toLowerCase().includes('bade');
    return {
      ...p,
      imageUrl: isBade
        ? '/assets/aistudio/image_8f6c797d.png'
        : '/assets/aistudio/image_7c595723.png',
    };
  }
  return p;
}

export async function fetchActiveProducts(): Promise<Product[]> {
  const path = 'products';
  try {
    const q = query(collection(db, path), where('active', '==', true), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) {
      return [];
    }
    const list = snap.docs.map((d) =>
      normalizeProductMedia({...(d.data() as Product), id: d.id}),
    );
    return list.sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAllProductsAdmin(): Promise<Product[]> {
  const path = 'products';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) =>
      normalizeProductMedia({...(d.data() as Product), id: d.id}),
    );
    return list.sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveProduct(product: Omit<Product, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  const safeId = sanitizeId(product.id);
  const path = `products/${safeId}`;
  try {
    const ref = doc(db, 'products', safeId);
    const existingSnap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      id: safeId,
      name: clampStr(product.name, 120),
      subtitle: clampStr(product.subtitle, 120),
      description: clampStr(product.description, 1200),
      price: Math.max(1, Math.min(100000, Math.round(Number(product.price) * 100) / 100)),
      piecesPerPack: Math.max(1, Math.min(1000, Math.floor(Number(product.piecesPerPack) || 1))),
      stock: Math.max(0, Math.min(100000, Math.floor(Number(product.stock) || 0))),
      imageUrl: clampStr(product.imageUrl, 1000),
      category: clampStr(product.category, 60) || 'Murmura Laddu',
      featured: Boolean(product.featured),
      active: Boolean(product.active),
      updatedAt: serverTimestamp(),
    };

    if (typeof product.compareAtPrice === 'number' && product.compareAtPrice > 0) {
      payload.compareAtPrice = Math.round(product.compareAtPrice * 100) / 100;
    }
    if (typeof product.weightGrams === 'number' && product.weightGrams > 0) {
      payload.weightGrams = Math.floor(product.weightGrams);
    }
    if (product.badge && product.badge.trim()) {
      payload.badge = clampStr(product.badge, 40);
    }
    if (typeof product.sortOrder === 'number') {
      payload.sortOrder = Math.max(0, Math.min(1000, Math.floor(product.sortOrder)));
    }

    if (isNew || !existingSnap.exists()) {
      payload.createdAt = serverTimestamp();
      await setDoc(ref, payload);
    } else {
      payload.createdAt = existingSnap.data().createdAt;
      await setDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function seedDefaultProducts(): Promise<void> {
  for (const item of DEFAULT_PRODUCTS) {
    await saveProduct(item, true);
  }
  await saveStoreSettings(DEFAULT_STORE_SETTINGS);
}

export async function removeProduct(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchStoreSettings(): Promise<StoreSettings> {
  const path = 'settings/store';
  try {
    const snap = await getDoc(doc(db, 'settings', 'store'));
    if (!snap.exists()) {
      return DEFAULT_STORE_SETTINGS;
    }
    return snap.data() as StoreSettings;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveStoreSettings(settings: Omit<StoreSettings, 'updatedAt'>): Promise<void> {
  const path = 'settings/store';
  try {
    await setDoc(doc(db, 'settings', 'store'), {
      codEnabled: Boolean(settings.codEnabled),
      onlineGatewayEnabled: Boolean(settings.onlineGatewayEnabled),
      upiId: clampStr(settings.upiId, 100) || 'auspecial@okaxis',
      whatsappNumber: clampStr(settings.whatsappNumber, 20) || '919876543210',
      freeShippingThreshold: Math.max(0, Number(settings.freeShippingThreshold) || 0),
      shippingFee: Math.max(0, Number(settings.shippingFee) || 0),
      storePhone: clampStr(settings.storePhone, 25),
      storeEmail: clampStr(settings.storeEmail, 120),
      storeAddress: clampStr(settings.storeAddress, 250),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchReviews(): Promise<Review[]> {
  const path = 'reviews';
  try {
    const q = query(collection(db, path), where('rating', '>=', 1), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({...(d.data() as Review), id: d.id}));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitReview(input: {
  authorName: string;
  city: string;
  rating: number;
  comment: string;
  productName: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Please sign in first to submit a review.');
  }
  const reviewId = `rev_${uid.slice(0, 8)}_${Date.now()}`;
  const path = `reviews/${reviewId}`;
  try {
    await setDoc(doc(db, 'reviews', reviewId), {
      userId: uid,
      authorName: clampStr(input.authorName, 80),
      city: clampStr(input.city, 60),
      rating: Math.max(1, Math.min(5, Math.floor(input.rating))),
      comment: clampStr(input.comment, 500),
      productName: clampStr(input.productName, 100),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function resolveCustomerEmail(user: User, fallbackMobile?: string): string {
  if (user.email && user.email.trim().length >= 3) {
    return clampStr(user.email, 150);
  }
  const digits = extractIndianMobile10(user.phoneNumber || fallbackMobile);
  if (/^[6-9][0-9]{9}$/.test(digits)) {
    return `${digits}@phone.auspecial.in`;
  }
  return 'customer@auspecial.in';
}

function sanitizeSavedAddresses(list: SavedAddress[]): SavedAddress[] {
  const cleaned = list
    .slice(0, 5)
    .map((addr) => {
      const mobile10 = extractIndianMobile10(addr.mobile);
      const pin6 = (addr.pinCode || '').replace(/\D/g, '').slice(0, 6);
      const item: SavedAddress = {
        id: sanitizeId(addr.id || `addr_${Date.now()}`),
        label: clampStr(addr.label || 'Home', 40) || 'Home',
        recipientName: clampStr(addr.recipientName, 100),
        mobile: mobile10,
        address: clampStr(addr.address, 500),
        pinCode: pin6,
        isDefault: Boolean(addr.isDefault),
      };
      if (addr.city?.trim()) item.city = clampStr(addr.city, 80);
      if (addr.state?.trim()) item.state = clampStr(addr.state, 80);
      return item;
    })
    .filter(
      (a) =>
        a.recipientName.length >= 2 &&
        /^[6-9][0-9]{9}$/.test(a.mobile) &&
        a.address.length >= 5 &&
        /^[1-9][0-9]{5}$/.test(a.pinCode),
    );

  if (cleaned.length > 0 && !cleaned.some((a) => a.isDefault)) {
    cleaned[0].isDefault = true;
  }
  return cleaned;
}

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified || !user.email) {
    return false;
  }
  // Server-side cryptographic verification of Firebase ID token + Admin allowlist
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/auth/verify-admin', {
      method: 'POST',
      headers: {Authorization: `Bearer ${idToken}`},
    });
    if (res.ok) {
      const data = (await res.json()) as {authorized?: boolean; role?: string};
      return Boolean(data.authorized && data.role === 'admin');
    }
    if (res.status === 401 || res.status === 403) {
      return false;
    }
  } catch {
    // Only evaluate Firestore admin registry fallback if network call failed
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists() && snap.data()?.role === 'admin';
  } catch {
    return false;
  }
}

export async function syncCustomerOnAuth(user: User, preferredName?: string): Promise<Customer | null> {
  const path = `customers/${user.uid}`;
  const phone10 = extractIndianMobile10(user.phoneNumber);
  const hasVerifiedPhone = Boolean(user.phoneNumber && /^[6-9][0-9]{9}$/.test(phone10));
  const resolvedEmail = resolveCustomerEmail(user, phone10);

  try {
    const ref = doc(db, 'customers', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const nameVal =
        clampStr(preferredName || user.displayName || (hasVerifiedPhone ? `Customer ${phone10.slice(-4)}` : 'AU Customer'), 100) ||
        'AU Customer';
      const payload = {
        uid: user.uid,
        role: 'customer' as const,
        name: nameVal,
        email: resolvedEmail,
        mobile: hasVerifiedPhone ? phone10 : '',
        phoneVerified: hasVerifiedPhone,
        savedAddresses: [],
        totalOrders: 0,
        totalSpent: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return payload as unknown as Customer;
    } else {
      const existing = snap.data() as Customer;
      const updates: Record<string, unknown> = {
        role: 'customer',
        updatedAt: serverTimestamp(),
      };
      if (preferredName && preferredName.trim().length >= 2) {
        updates.name = clampStr(preferredName, 100);
      }
      if (hasVerifiedPhone) {
        updates.mobile = phone10;
        updates.phoneVerified = true;
      }
      if (user.email && existing.email !== user.email) {
        updates.email = clampStr(user.email, 150);
      }
      await updateDoc(ref, updates);
      const refreshed = await getDoc(ref);
      return refreshed.exists() ? (refreshed.data() as Customer) : existing;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function upsertCustomerOnOrder(params: {
  user: User;
  name: string;
  mobile: string;
  address: string;
  city?: string;
  state?: string;
  pinCode: string;
  orderTotal: number;
  saveToAddressBook?: boolean;
}): Promise<void> {
  const {user, name, mobile, address, city, state, pinCode, orderTotal, saveToAddressBook} = params;
  const path = `customers/${user.uid}`;
  const cleanMobile = extractIndianMobile10(mobile);
  const cleanPin = pinCode.replace(/\D/g, '').slice(0, 6);
  const hasVerifiedPhone = Boolean(
    user.phoneNumber && extractIndianMobile10(user.phoneNumber) === cleanMobile,
  );

  try {
    const ref = doc(db, 'customers', user.uid);
    const snap = await getDoc(ref);
    const candidateAddr: SavedAddress = {
      id: `addr_${cleanPin}_${Date.now().toString().slice(-4)}`,
      label: 'Home',
      recipientName: clampStr(name, 100),
      mobile: cleanMobile,
      address: clampStr(address, 500),
      city: city?.trim() ? clampStr(city, 80) : undefined,
      state: state?.trim() ? clampStr(state, 80) : undefined,
      pinCode: cleanPin,
      isDefault: true,
    };

    if (!snap.exists()) {
      const initialSaved = sanitizeSavedAddresses([candidateAddr]);
      await setDoc(ref, {
        uid: user.uid,
        role: 'customer',
        name: clampStr(name, 100),
        email: resolveCustomerEmail(user, cleanMobile),
        mobile: cleanMobile,
        phoneVerified: hasVerifiedPhone,
        defaultAddress: clampStr(address, 500),
        defaultPinCode: cleanPin,
        savedAddresses: initialSaved,
        totalOrders: 0,
        totalSpent: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(ref, {
        totalOrders: 1,
        totalSpent: Math.round(orderTotal * 100) / 100,
        lastOrderAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const prev = snap.data() as Customer;
      const updates: Record<string, unknown> = {
        role: 'customer',
        name: clampStr(name, 100),
        mobile: cleanMobile,
        defaultAddress: clampStr(address, 500),
        defaultPinCode: cleanPin,
        totalOrders: (prev.totalOrders || 0) + 1,
        totalSpent: Math.round(((prev.totalSpent || 0) + orderTotal) * 100) / 100,
        lastOrderAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (hasVerifiedPhone || prev.phoneVerified) {
        updates.phoneVerified = true;
      }
      if (saveToAddressBook) {
        const existingList = prev.savedAddresses || [];
        const alreadySaved = existingList.some(
          (a) =>
            a.address.trim().toLowerCase() === candidateAddr.address.toLowerCase() &&
            a.pinCode === candidateAddr.pinCode,
        );
        if (!alreadySaved && existingList.length < 5) {
          const nextList = existingList.map((a) => ({...a, isDefault: false}));
          nextList.unshift(candidateAddr);
          updates.savedAddresses = sanitizeSavedAddresses(nextList);
        }
      }
      await updateDoc(ref, updates);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchCustomerProfile(uid: string): Promise<Customer | null> {
  const path = `customers/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'customers', uid));
    return snap.exists() ? (snap.data() as Customer) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveCustomerProfile(params: {
  user: User;
  name: string;
  email?: string;
  mobile: string;
  defaultAddress: string;
  defaultPinCode: string;
  savedAddresses?: SavedAddress[];
}): Promise<Customer> {
  const {user, name, email, mobile, defaultAddress, defaultPinCode, savedAddresses} = params;
  const path = `customers/${user.uid}`;
  const cleanMobile = extractIndianMobile10(mobile);
  const cleanPin = defaultPinCode.replace(/\D/g, '').slice(0, 6);
  const phone10 = extractIndianMobile10(user.phoneNumber);
  const isPhoneVerified = Boolean(user.phoneNumber && phone10 === cleanMobile);
  const resolvedEmail =
    email && email.trim().includes('@')
      ? clampStr(email.trim(), 150)
      : resolveCustomerEmail(user, cleanMobile);

  try {
    const ref = doc(db, 'customers', user.uid);
    const snap = await getDoc(ref);
    const sanitizedList = savedAddresses ? sanitizeSavedAddresses(savedAddresses) : undefined;

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        role: 'customer',
        name: clampStr(name, 100),
        email: resolvedEmail,
        mobile: cleanMobile,
        phoneVerified: isPhoneVerified,
        defaultAddress: clampStr(defaultAddress, 500),
        defaultPinCode: cleanPin,
        savedAddresses: sanitizedList || [],
        totalOrders: 0,
        totalSpent: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return payload as unknown as Customer;
    } else {
      const prev = snap.data() as Customer;
      const updates: Record<string, unknown> = {
        role: 'customer',
        name: clampStr(name, 100),
        email: resolvedEmail,
        mobile: cleanMobile,
        phoneVerified: isPhoneVerified || Boolean(prev.phoneVerified),
        defaultAddress: clampStr(defaultAddress, 500),
        defaultPinCode: cleanPin,
        updatedAt: serverTimestamp(),
      };
      if (sanitizedList) {
        updates.savedAddresses = sanitizedList;
      }
      await updateDoc(ref, updates);
      const updated = await getDoc(ref);
      return updated.data() as Customer;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveCustomerAddresses(
  user: User,
  addresses: SavedAddress[],
  fallbackName?: string,
): Promise<Customer> {
  const sanitized = sanitizeSavedAddresses(addresses);
  const def = sanitized.find((a) => a.isDefault) || sanitized[0];
  const current = await fetchCustomerProfile(user.uid);
  return saveCustomerProfile({
    user,
    name: current?.name || fallbackName || user.displayName || 'AU Customer',
    email: current?.email,
    mobile: current?.mobile || def?.mobile || extractIndianMobile10(user.phoneNumber),
    defaultAddress: def?.address || current?.defaultAddress || '',
    defaultPinCode: def?.pinCode || current?.defaultPinCode || '',
    savedAddresses: sanitized,
  });
}

export async function createOrder(input: {
  user: User;
  orderNumber?: string;
  customerName: string;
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
  status?: OrderStatus;
  notes?: string;
  saveToAddressBook?: boolean;
}): Promise<Order> {
  const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const orderNumber = input.orderNumber || `AU-${String(Date.now()).slice(-6)}`;
  const path = `orders/${orderId}`;

  const sanitizedItems = input.items.slice(0, 20).map((item) => ({
    productId: clampStr(item.productId, 64),
    name: clampStr(item.name, 120),
    subtitle: clampStr(item.subtitle, 120),
    price: Number(item.price),
    quantity: Math.max(1, Math.min(100, Math.floor(item.quantity))),
    imageUrl: clampStr(item.imageUrl, 1000),
  }));

  const resolvedStatus: OrderStatus =
    input.status || (input.paymentStatus === 'paid' ? 'confirmed' : 'pending');

  const cleanMobile = extractIndianMobile10(input.mobile);
  const payload: Record<string, unknown> = {
    orderNumber,
    userId: input.user.uid,
    customerName: clampStr(input.customerName, 100),
    customerEmail: resolveCustomerEmail(input.user, cleanMobile),
    mobile: cleanMobile,
    address: clampStr(input.address, 500),
    pinCode: clampStr(input.pinCode, 10),
    items: sanitizedItems,
    subtotal: Math.round(input.subtotal * 100) / 100,
    shippingFee: Math.round(input.shippingFee * 100) / 100,
    totalAmount: Math.round(input.totalAmount * 100) / 100,
    paymentMethod: input.paymentMethod,
    paymentStatus: input.paymentStatus,
    status: resolvedStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.city?.trim()) payload.city = clampStr(input.city, 80);
  if (input.state?.trim()) payload.state = clampStr(input.state, 80);
  if (input.paymentReference?.trim()) payload.paymentReference = clampStr(input.paymentReference, 120);
  if (input.notes?.trim()) payload.notes = clampStr(input.notes, 300);

  try {
    await setDoc(doc(db, 'orders', orderId), payload);
    if (input.paymentStatus !== 'unpaid' && input.paymentStatus !== 'failed') {
      await upsertCustomerOnOrder({
        user: input.user,
        name: input.customerName,
        mobile: cleanMobile,
        address: input.address,
        city: input.city,
        state: input.state,
        pinCode: input.pinCode,
        orderTotal: input.totalAmount,
        saveToAddressBook: input.saveToAddressBook,
      });
    }

    return {
      ...(payload as unknown as Order),
      id: orderId,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markOrderPaidAfterRetry(params: {
  orderId: string;
  paymentMethod: PaymentMethod;
  paymentReference: string;
}): Promise<void> {
  const path = `orders/${params.orderId}`;
  try {
    await updateDoc(doc(db, 'orders', params.orderId), {
      paymentMethod: params.paymentMethod,
      paymentStatus: 'paid',
      paymentReference: clampStr(params.paymentReference, 120),
      status: 'confirmed',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchUserOrders(uid: string): Promise<Order[]> {
  const path = 'orders';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({...(d.data() as Order), id: d.id}));
  } catch (err) {
    // Fallback without orderBy if composite index hasn't built yet
    try {
      const qFallback = query(collection(db, path), where('userId', '==', uid), limit(50));
      const snap = await getDocs(qFallback);
      const rows = snap.docs.map((d) => ({...(d.data() as Order), id: d.id}));
      return rows.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.LIST, path);
    }
  }
}

export async function fetchAllOrdersAdmin(): Promise<Order[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => ({...(d.data() as Order), id: d.id}));
    return rows.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateOrderStatusAdmin(
  orderId: string,
  status: OrderStatus,
  paymentStatus?: PaymentStatus,
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    const updates: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (paymentStatus) {
      updates.paymentStatus = paymentStatus;
    }
    await updateDoc(doc(db, 'orders', orderId), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function cancelOwnOrder(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchAllCustomersAdmin(): Promise<Customer[]> {
  const path = 'customers';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => d.data() as Customer);
    return rows.sort((a, b) => (b.totalSpent || 0) - (a.totalSpent || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function getMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as {toMillis: () => number}).toMillis === 'function') {
    return (ts as {toMillis: () => number}).toMillis();
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    return new Date(ts).getTime() || 0;
  }
  return 0;
}

export function formatOrderDate(ts: unknown): string {
  const ms = getMillis(ts);
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
