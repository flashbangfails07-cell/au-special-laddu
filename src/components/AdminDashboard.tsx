import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  Database,
  Eye,
  EyeOff,
  IndianRupee,
  Lock,
  LogOut,
  Mail,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  ShoppingCart,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent} from 'react';
import {BRAND_IMAGES} from '../data/defaultCatalog';
import {
  isAdminEmail,
  logoutUser,
  sendAdminPasswordReset,
  sendAdminVerificationEmail,
  signInAdminWithEmailPassword,
  signInWithGoogle,
} from '../firebase';
import {
  fetchAllCustomersAdmin,
  fetchAllOrdersAdmin,
  fetchAllProductsAdmin,
  formatOrderDate,
  removeProduct,
  saveProduct,
  saveStoreSettings,
  seedDefaultProducts,
  updateOrderStatusAdmin,
} from '../services/storeService';
import type {
  Customer,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  StoreSettings,
} from '../types';

interface AdminDashboardProps {
  user: User | null;
  isAdmin: boolean;
  authReady: boolean;
  settings: StoreSettings;
  onSettingsUpdated: (s: StoreSettings) => void;
  onCatalogUpdated: () => void;
  onRefreshAdminCheck: () => Promise<boolean>;
  onGoToCustomerAccount?: () => void;
  onBackToShop: () => void;
}

type AdminTab = 'overview' | 'products' | 'orders' | 'customers' | 'settings';

const EMPTY_PRODUCT_FORM = {
  id: '',
  name: '',
  subtitle: '',
  description: '',
  price: 159,
  compareAtPrice: 199,
  piecesPerPack: 12,
  weightGrams: 350,
  stock: 50,
  imageUrl: BRAND_IMAGES.badeLaddu,
  category: 'Murmura Laddu',
  badge: '',
  featured: true,
  active: true,
  sortOrder: 10,
};

function getPaymentStatusBadge(status: PaymentStatus): {label: string; cls: string} {
  switch (status) {
    case 'paid':
      return {label: 'PAID', cls: 'bg-emerald-50 text-emerald-900 border-emerald-200'};
    case 'cod_pending':
      return {label: 'PAYMENT PENDING', cls: 'bg-amber-50 text-amber-900 border-amber-200'};
    case 'unpaid':
      return {label: 'UNPAID', cls: 'bg-red-50 text-red-800 border-red-200'};
    case 'failed':
      return {label: 'PAYMENT FAILED', cls: 'bg-red-50 text-red-800 border-red-200'};
    default:
      return {label: 'PENDING', cls: 'bg-[#F5F0E1] text-[#354B40] border-[#D8CEB4]'};
  }
}

export function AdminDashboard({
  user,
  isAdmin,
  authReady,
  settings,
  onSettingsUpdated,
  onCatalogUpdated,
  onRefreshAdminCheck,
  onGoToCustomerAccount,
  onBackToShop,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [bannerMsg, setBannerMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Admin Login Form State
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingInAdmin, setSigningInAdmin] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [authError, setAuthError] = useState('');

  // Product editor modal state
  const [editingProduct, setEditingProduct] = useState<typeof EMPTY_PRODUCT_FORM | null>(null);
  const [isNewProduct, setIsNewProduct] = useState(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  // Order filters & inline product price editor
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [orderPaymentFilter, setOrderPaymentFilter] = useState<'all' | 'online' | 'cod'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [quickPriceEdit, setQuickPriceEdit] = useState<{id: string; price: string} | null>(null);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<StoreSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setSettingsForm(settings);
  }, [settings]);

  const loadAdminData = useCallback(async () => {
    if (!user || !isAdmin) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const [prods, ords, custs] = await Promise.all([
        fetchAllProductsAdmin(),
        fetchAllOrdersAdmin(),
        fetchAllCustomersAdmin(),
      ]);
      setProducts(prods);
      setOrders(ords);
      setCustomers(custs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load admin records.');
    } finally {
      setLoading(false);
    }
  }, [user, isAdmin]);

  useEffect(() => {
    if (authReady && user && isAdmin) {
      loadAdminData();
    }
  }, [authReady, user, isAdmin, loadAdminData]);

  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const totalRevenue = validOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
    const pendingCount = orders.filter(
      (o) => o.status === 'pending' || o.status === 'confirmed' || o.status === 'packed',
    ).length;

    const productSalesMap = new Map<string, {name: string; units: number; revenue: number}>();
    for (const o of validOrders) {
      for (const item of o.items) {
        const prev = productSalesMap.get(item.productId) || {
          name: item.name,
          units: 0,
          revenue: 0,
        };
        prev.units += item.quantity;
        prev.revenue += item.price * item.quantity;
        productSalesMap.set(item.productId, prev);
      }
    }

    return {
      totalRevenue,
      totalOrders: orders.length,
      pendingCount,
      totalCustomers: customers.length,
      productBreakdown: Array.from(productSalesMap.values()).sort((a, b) => b.revenue - a.revenue),
    };
  }, [orders, customers]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (orderPaymentFilter === 'cod' && o.paymentMethod !== 'Cash on Delivery') return false;
      if (orderPaymentFilter === 'online' && o.paymentMethod === 'Cash on Delivery') return false;
      if (orderSearch.trim()) {
        const q = orderSearch.toLowerCase();
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.mobile.includes(q) ||
          o.pinCode.includes(q) ||
          (o.paymentReference && o.paymentReference.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [orders, orderStatusFilter, orderPaymentFilter, orderSearch]);

  const handleSeedCatalog = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      await seedDefaultProducts();
      await loadAdminData();
      onCatalogUpdated();
      setBannerMsg(
        'Official AU Special Bade (₹159) & Chhote (₹99) Murmura Laddu photos and prices synced to Firestore.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to sync catalog.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickPriceSave = async (product: Product) => {
    if (!quickPriceEdit) return;
    const parsed = Math.round(Number(quickPriceEdit.price));
    if (!Number.isFinite(parsed) || parsed < 1) {
      setErrorMsg('Please enter a valid price in ₹ (minimum ₹1).');
      return;
    }
    setErrorMsg('');
    try {
      await saveProduct({...product, price: parsed}, false);
      setProducts((prev) =>
        prev.map((item) => (item.id === product.id ? {...item, price: parsed} : item)),
      );
      setQuickPriceEdit(null);
      onCatalogUpdated();
      setBannerMsg(`Updated price for "${product.name}" to ₹${parsed.toLocaleString('en-IN')}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update price.');
    }
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingProduct) return;
    setUploadingImage(true);
    setErrorMsg('');

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read file'));
        reader.readAsDataURL(file);
      });

      const idToken = user ? await user.getIdToken() : '';
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({filename: file.name, dataUrl}),
      });
      const json = (await res.json()) as {url?: string; error?: string};
      if (!res.ok || !json.url) {
        throw new Error(json.error || 'Image upload failed');
      }
      setEditingProduct({...editingProduct, imageUrl: json.url});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    setSavingProduct(true);
    setErrorMsg('');
    try {
      const slugId =
        editingProduct.id.trim() ||
        editingProduct.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 48);

      await saveProduct({...editingProduct, id: slugId}, isNewProduct);
      setEditingProduct(null);
      await loadAdminData();
      onCatalogUpdated();
      setBannerMsg(`Saved product "${editingProduct.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    setErrorMsg('');
    try {
      await removeProduct(product.id);
      await loadAdminData();
      onCatalogUpdated();
      setBannerMsg(`Removed product "${product.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete product.');
    }
  };

  const handleUpdateOrder = async (
    orderId: string,
    status: OrderStatus,
    paymentStatus?: PaymentStatus,
  ) => {
    setErrorMsg('');
    try {
      await updateOrderStatusAdmin(orderId, status, paymentStatus);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? {...o, status, paymentStatus: paymentStatus || o.paymentStatus} : o,
        ),
      );
      setBannerMsg('Order status updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update order status.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setErrorMsg('');
    try {
      await saveStoreSettings(settingsForm);
      onSettingsUpdated(settingsForm);
      setBannerMsg('Store payment & shipping settings updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save store settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAdminEmailLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setSigningInAdmin(true);
    try {
      const loggedIn = await signInAdminWithEmailPassword(loginEmail, loginPassword);
      setLoginPassword('');
      const verifiedAdmin = await onRefreshAdminCheck();
      if (!verifiedAdmin) {
        if (isAdminEmail(loggedIn.email) && !loggedIn.emailVerified) {
          setAuthNotice(
            'Your Admin password is valid, and Firebase requires your email address to be verified once before accessing the Admin Dashboard.',
          );
        } else {
          setAuthError(
            `Access denied: ${loggedIn.email || 'this account'} does not hold Store Admin privileges.`,
          );
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin login failed.');
    } finally {
      setSigningInAdmin(false);
    }
  };

  const handleAdminGoogleLogin = async () => {
    setAuthError('');
    setAuthNotice('');
    setSigningInAdmin(true);
    try {
      await signInWithGoogle();
      const verifiedAdmin = await onRefreshAdminCheck();
      if (!verifiedAdmin) {
        setAuthError('Access denied: only the authorized Store Admin email may enter.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Admin sign-in failed.');
    } finally {
      setSigningInAdmin(false);
    }
  };

  const handleSendAdminVerification = async () => {
    if (!user) return;
    setAuthError('');
    setAuthNotice('');
    setSigningInAdmin(true);
    try {
      await sendAdminVerificationEmail(user);
      setAuthNotice(
        `Verification link sent to ${user.email}. Click the link in your inbox, then click "I've Verified — Enter Dashboard" below.`,
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not send verification email.');
    } finally {
      setSigningInAdmin(false);
    }
  };

  const handleRefreshEmailVerification = async () => {
    if (!user) return;
    setAuthError('');
    setSigningInAdmin(true);
    try {
      await user.reload();
      await user.getIdToken(true);
      const ok = await onRefreshAdminCheck();
      if (!ok) {
        setAuthNotice('Email is not marked verified yet. Please click the verification link in your inbox and retry.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not refresh verification status.');
    } finally {
      setSigningInAdmin(false);
    }
  };

  const handleAdminPasswordReset = async () => {
    setAuthError('');
    setAuthNotice('');
    try {
      await sendAdminPasswordReset(loginEmail);
      setAuthNotice(`Password reset link sent to ${loginEmail.trim()}.`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not send reset email.');
    }
  };

  // Unauthenticated or Non-Admin Security Gate (Dedicated Admin Login Page)
  if (!authReady) {
    return (
      <section className="max-w-lg mx-auto px-4 py-16 min-h-[70vh] flex flex-col justify-center">
        <div className="bg-white border border-[#EAE1C8] rounded-2xl p-8 text-center animate-pulse h-64" />
      </section>
    );
  }

  if (!user || !isAdmin) {
    const needsEmailVerify = Boolean(user && isAdminEmail(user.email) && !user.emailVerified);

    return (
      <section className="max-w-md mx-auto px-4 py-12 sm:py-16 min-h-[74vh] flex flex-col justify-center">
        <div className="bg-white border border-[#EAE1C8] rounded-2xl overflow-hidden shadow-md">
          <div className="bg-[#0F3D2E] text-white px-6 py-6 text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-[#09261C] border border-[#EAB308]/50 text-[#F4CB4D] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F4CB4D]">
              AU Special Store Administration
            </p>
            <h1 className="font-display text-2xl font-semibold text-white">
              {needsEmailVerify
                ? 'Verify Admin Email'
                : user
                ? 'Admin Access Restricted'
                : 'Secure Admin Login'}
            </h1>
          </div>

          <div className="p-6 sm:p-7 space-y-5">
            {authError && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5 rounded-lg flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            {authNotice && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-3.5 py-2.5 rounded-lg">
                {authNotice}
              </div>
            )}

            {needsEmailVerify && user ? (
              <div className="space-y-4 text-center">
                <p className="text-sm text-[#4A5D52] leading-relaxed">
                  Signed in as <strong className="text-[#0F3D2E]">{user.email}</strong>. Verify your
                  email address once to unlock the Admin Dashboard.
                </p>
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    disabled={signingInAdmin}
                    onClick={handleRefreshEmailVerification}
                    className="w-full py-3 px-4 min-h-[44px] bg-[#EAB308] text-[#09261C] text-sm font-bold rounded-lg hover:bg-[#D99B16] cursor-pointer"
                  >
                    {signingInAdmin ? 'Checking...' : "I've Verified — Enter Admin Dashboard"}
                  </button>
                  <button
                    type="button"
                    disabled={signingInAdmin}
                    onClick={handleSendAdminVerification}
                    className="w-full py-2.5 px-4 min-h-[44px] bg-[#0F3D2E] text-white text-sm font-semibold rounded-lg hover:bg-[#16513D] cursor-pointer"
                  >
                    Send Verification Email
                  </button>
                  <button
                    type="button"
                    disabled={signingInAdmin}
                    onClick={handleAdminGoogleLogin}
                    className="w-full py-2.5 px-4 border border-[#0F3D2E] text-[#0F3D2E] text-xs font-semibold rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
                  >
                    Or Sign in with Google (Instant Verified Gmail)
                  </button>
                  <button
                    type="button"
                    onClick={() => logoutUser()}
                    className="w-full py-2 text-xs font-medium text-[#546A5E] hover:text-[#0F3D2E] cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : user ? (
              <div className="space-y-4 text-center">
                <p className="text-sm text-[#4A5D52] leading-relaxed">
                  Signed in as{' '}
                  <strong className="text-[#0F3D2E]">
                    {user.email || user.phoneNumber || 'Customer Account'}
                  </strong>
                  . Customer accounts cannot access Admin pages or controls.
                </p>
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => logoutUser()}
                    className="w-full py-3 px-5 min-h-[44px] bg-[#0F3D2E] text-white text-sm font-semibold rounded-lg hover:bg-[#16513D] cursor-pointer"
                  >
                    Sign Out & Switch to Admin Account
                  </button>
                  {onGoToCustomerAccount && (
                    <button
                      type="button"
                      onClick={onGoToCustomerAccount}
                      className="w-full py-2.5 px-5 bg-[#EAB308] text-[#09261C] text-sm font-bold rounded-lg hover:bg-[#D99B16] cursor-pointer"
                    >
                      Go to My Customer Account
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onBackToShop}
                    className="w-full py-2.5 px-5 border border-[#D8CEB4] text-[#354B40] text-sm font-medium rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
                  >
                    Return to Storefront
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleAdminEmailLogin} className="space-y-4">
                <p className="text-xs text-[#4A5D52] text-center">
                  Sign in with your authorized store administrator Email & Password to manage
                  products, prices, photos, orders, payments, and customers.
                </p>

                <div>
                  <label
                    htmlFor="admin-email"
                    className="block text-xs font-medium text-[#354B40] mb-1"
                  >
                    Admin Email *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#546A5E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="admin-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="abusaadshaikh08@gmail.com"
                      className="w-full pl-10 pr-3.5 py-2.5 bg-[#FCFBF7] border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] focus:outline-none focus:border-[#0F3D2E]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="admin-password"
                      className="block text-xs font-medium text-[#354B40]"
                    >
                      Password *
                    </label>
                    <button
                      type="button"
                      onClick={handleAdminPasswordReset}
                      className="text-[11px] font-semibold text-[#1E684E] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#546A5E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter Admin Password"
                      className="w-full pl-10 pr-10 py-2.5 bg-[#FCFBF7] border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] focus:outline-none focus:border-[#0F3D2E]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#546A5E] hover:text-[#0F3D2E] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={signingInAdmin}
                  className="w-full py-3 px-5 min-h-[44px] bg-[#0F3D2E] text-white text-sm font-semibold rounded-lg hover:bg-[#16513D] disabled:opacity-50 cursor-pointer"
                >
                  {signingInAdmin ? 'Verifying Admin...' : 'Sign In to Admin Dashboard'}
                </button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[#EAE1C8]" />
                  <span className="shrink mx-3 text-[11px] font-medium text-[#7A8B82] uppercase">
                    Or verified Gmail
                  </span>
                  <div className="flex-grow border-t border-[#EAE1C8]" />
                </div>

                <button
                  type="button"
                  disabled={signingInAdmin}
                  onClick={handleAdminGoogleLogin}
                  className="w-full py-2.5 px-4 min-h-[44px] border border-[#0F3D2E] bg-[#FCFBF7] text-[#0F3D2E] text-sm font-semibold rounded-lg hover:bg-[#F5F0E1] disabled:opacity-50 cursor-pointer"
                >
                  Continue with Google (Admin)
                </button>

                <button
                  type="button"
                  onClick={onBackToShop}
                  className="w-full py-2 text-xs font-medium text-[#546A5E] hover:text-[#0F3D2E] cursor-pointer"
                >
                  Return to Storefront
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 min-h-[78vh]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#EAE1C8]">
        <div>
          <button
            type="button"
            onClick={onBackToShop}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E684E] hover:text-[#0F3D2E] mb-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Storefront</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#0F3D2E]">
            AU Special Admin Dashboard
          </h1>
          <p className="text-xs text-[#546A5E] mt-1">Signed in as {user.email}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {products.length === 0 && (
            <button
              type="button"
              onClick={handleSeedCatalog}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#EAB308] text-[#09261C] text-xs font-bold rounded-lg hover:bg-[#D99B16] cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Publish Official ₹159 & ₹99 Products</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadAdminData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#D8CEB4] bg-white rounded-lg text-xs font-semibold text-[#0F3D2E] hover:bg-[#F5F0E1] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => logoutUser()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#D8CEB4] bg-white rounded-lg text-xs font-semibold text-[#354B40] hover:bg-[#F5F0E1] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div className="mt-4 bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 rounded-xl text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-700" />
            <span>{bannerMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMsg('')}
            className="text-emerald-800 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="mt-4 bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-sm">
          {errorMsg}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
        <div className="bg-white border border-[#EAE1C8] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#546A5E]">
            <span>Total Revenue</span>
            <IndianRupee className="w-4 h-4 text-[#D99B16]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#0F3D2E] tabular-nums">
            ₹{metrics.totalRevenue.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-white border border-[#EAE1C8] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#546A5E]">
            <span>Total Orders</span>
            <ShoppingCart className="w-4 h-4 text-[#1E684E]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#0F3D2E] tabular-nums">
            {metrics.totalOrders}
          </div>
        </div>
        <div className="bg-white border border-[#EAE1C8] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#546A5E]">
            <span>Active / Pending</span>
            <Package className="w-4 h-4 text-[#D99B16]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#0F3D2E] tabular-nums">
            {metrics.pendingCount}
          </div>
        </div>
        <div className="bg-white border border-[#EAE1C8] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#546A5E]">
            <span>Customers</span>
            <Users className="w-4 h-4 text-[#1E684E]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#0F3D2E] tabular-nums">
            {metrics.totalCustomers}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="mt-6 flex items-center gap-1 p-1 bg-[#F5F0E1] rounded-xl overflow-x-auto">
        {(
          [
            {id: 'overview', label: 'Sales & Overview', icon: BarChart3},
            {id: 'products', label: `Products (${products.length})`, icon: Package},
            {id: 'orders', label: `Orders (${orders.length})`, icon: ShoppingCart},
            {id: 'customers', label: `Customers (${customers.length})`, icon: Users},
            {id: 'settings', label: 'Store & Payments', icon: Settings},
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-white text-[#0F3D2E] shadow-xs'
                  : 'text-[#4A5D52] hover:text-[#0F3D2E]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#EAE1C8] rounded-xl p-6">
            <h2 className="font-display text-lg font-semibold text-[#0F3D2E] mb-4">
              Revenue by Product
            </h2>
            {metrics.productBreakdown.length === 0 ? (
              <p className="text-sm text-[#546A5E]">
                No completed order sales yet. Sales totals will appear here automatically.
              </p>
            ) : (
              <div className="space-y-4">
                {metrics.productBreakdown.map((row) => (
                  <div key={row.name} className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium text-[#0F3D2E]">{row.name}</span>
                      <span className="font-semibold tabular-nums text-[#0F3D2E]">
                        ₹{row.revenue.toLocaleString('en-IN')} ({row.units} packs)
                      </span>
                    </div>
                    <div className="h-2 bg-[#F5F0E1] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F3D2E] rounded-full"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round((row.revenue / Math.max(1, metrics.totalRevenue)) * 100),
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-[#EAE1C8] rounded-xl p-6">
            <h2 className="font-display text-lg font-semibold text-[#0F3D2E] mb-4">
              Recent Customer Orders
            </h2>
            {orders.length === 0 ? (
              <p className="text-sm text-[#546A5E]">No customer orders received yet.</p>
            ) : (
              <div className="divide-y divide-[#F0EAE0]">
                {orders.slice(0, 5).map((o) => {
                  const payBadge = getPaymentStatusBadge(o.paymentStatus);
                  return (
                    <div key={o.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#0F3D2E] truncate">
                          {o.customerName}{' '}
                          <span className="font-mono text-xs text-[#546A5E]">#{o.orderNumber}</span>
                        </div>
                        <div className="text-xs text-[#546A5E] flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span>{o.paymentMethod}</span>
                          <span>·</span>
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${payBadge.cls}`}
                          >
                            {payBadge.label}
                          </span>
                          <span>· PIN {o.pinCode}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-[#0F3D2E] tabular-nums">
                          ₹{o.totalAmount.toLocaleString('en-IN')}
                        </div>
                        <div className="text-xs capitalize text-[#1E684E]">{o.status}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PRODUCTS */}
      {tab === 'products' && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[#4A5D52]">
              Add products, update pricing, upload product photos, and manage packet stock.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSeedCatalog}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#D8CEB4] bg-white text-xs font-semibold text-[#0F3D2E] rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Sync Official ₹159 & ₹99 Products</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsNewProduct(true);
                  setEditingProduct({...EMPTY_PRODUCT_FORM});
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F3D2E] text-white text-xs font-semibold rounded-lg hover:bg-[#16513D] cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#F4CB4D]" />
                <span>Add New Product</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#EAE1C8] rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F5F0E1] text-xs font-semibold text-[#354B40] border-b border-[#EAE1C8]">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Pack Size</th>
                  <th className="py-3 px-4">Price</th>
                  <th className="py-3 px-4">Stock</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0]">
                {products.map((p) => {
                  const isSplitBade = p.imageUrl.includes('image_8f6c797d');
                  const isEditingPrice = quickPriceEdit?.id === p.id;
                  return (
                    <tr key={p.id} className="hover:bg-[#FCFBF7]">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-[#F5F0E1] shrink-0">
                            {isSplitBade ? (
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="absolute left-0 bottom-[-6%] w-[204%] max-w-none h-auto"
                              />
                            ) : (
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-[#0F3D2E]">{p.name}</div>
                            <div className="text-xs text-[#546A5E]">{p.category}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#354B40]">{p.subtitle}</td>
                      <td className="py-3.5 px-4 font-bold tabular-nums text-[#0F3D2E]">
                        {isEditingPrice ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              value={quickPriceEdit.price}
                              onChange={(e) =>
                                setQuickPriceEdit({id: p.id, price: e.target.value})
                              }
                              aria-label={`New price for ${p.name}`}
                              className="w-20 px-2 py-1 border border-[#0F3D2E] rounded text-xs tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => handleQuickPriceSave(p)}
                              className="px-2 py-1 bg-[#0F3D2E] text-white rounded text-[11px] font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setQuickPriceEdit(null)}
                              className="p-1 text-[#546A5E] hover:text-[#0F3D2E] cursor-pointer"
                              aria-label="Cancel price edit"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setQuickPriceEdit({id: p.id, price: String(p.price)})}
                            title="Click to update price"
                            className="inline-flex items-center gap-1.5 hover:text-[#1E684E] cursor-pointer"
                          >
                            <span>₹{p.price.toLocaleString('en-IN')}</span>
                            <Pencil className="w-3 h-3 text-[#7A8B82]" />
                          </button>
                        )}
                      </td>
                    <td className="py-3.5 px-4">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStock = Math.max(0, p.stock - 5);
                            await saveProduct({...p, stock: nextStock}, false);
                            setProducts((prev) =>
                              prev.map((item) =>
                                item.id === p.id ? {...item, stock: nextStock} : item,
                              ),
                            );
                            onCatalogUpdated();
                          }}
                          aria-label={`Decrease stock for ${p.name}`}
                          className="w-6 h-6 rounded border border-[#D8CEB4] text-xs font-semibold text-[#0F3D2E] hover:bg-[#F5F0E1] cursor-pointer"
                        >
                          -5
                        </button>
                        <span className="tabular-nums text-[#354B40] min-w-[60px] text-center">
                          {p.stock} packs
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStock = p.stock + 5;
                            await saveProduct({...p, stock: nextStock}, false);
                            setProducts((prev) =>
                              prev.map((item) =>
                                item.id === p.id ? {...item, stock: nextStock} : item,
                              ),
                            );
                            onCatalogUpdated();
                          }}
                          aria-label={`Increase stock for ${p.name}`}
                          className="w-6 h-6 rounded border border-[#D8CEB4] text-xs font-semibold text-[#0F3D2E] hover:bg-[#F5F0E1] cursor-pointer"
                        >
                          +5
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <span className={p.active ? 'text-[#1E684E] font-semibold' : 'text-red-700'}>
                        {p.active ? 'Active' : 'Hidden'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setIsNewProduct(false);
                            setEditingProduct({
                              id: p.id,
                              name: p.name,
                              subtitle: p.subtitle,
                              description: p.description,
                              price: p.price,
                              compareAtPrice: p.compareAtPrice || 0,
                              piecesPerPack: p.piecesPerPack,
                              weightGrams: p.weightGrams || 300,
                              stock: p.stock,
                              imageUrl: p.imageUrl,
                              category: p.category,
                              badge: p.badge || '',
                              featured: p.featured,
                              active: p.active,
                              sortOrder: p.sortOrder ?? 10,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#D8CEB4] rounded-md text-xs font-medium text-[#0F3D2E] hover:bg-[#F5F0E1] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(p)}
                          aria-label={`Delete ${p.name}`}
                          className="p-1.5 border border-red-200 rounded-md text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                    </tr>
                  );
                })}
                {products.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sm text-[#546A5E]">
                      No products saved in database yet. Click "Publish Official ₹159 & ₹99
                      Products" or "Add New Product".
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ORDERS */}
      {tab === 'orders' && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="search"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Search Order ID, customer, mobile, PIN, ref..."
              className="px-3.5 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] w-full sm:w-80 focus:outline-none focus:border-[#0F3D2E]"
            />
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#F5F0E1] rounded-lg">
                {(
                  [
                    {id: 'all', label: 'All Orders'},
                    {id: 'online', label: 'Online Payment'},
                    {id: 'cod', label: 'COD Orders'},
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setOrderPaymentFilter(mode.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                      orderPaymentFilter === mode.id
                        ? 'bg-white text-[#0F3D2E] shadow-xs'
                        : 'text-[#4A5D52] hover:text-[#0F3D2E]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="px-3.5 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] focus:outline-none focus:border-[#0F3D2E]"
              >
                <option value="all">All Delivery Statuses</option>
                <option value="pending">Pending</option>
                <option value="confirmed">Confirmed</option>
                <option value="packed">Packed</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="bg-white border border-[#EAE1C8] rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F5F0E1] text-xs font-semibold text-[#354B40] border-b border-[#EAE1C8]">
                <tr>
                  <th className="py-3 px-4">Order</th>
                  <th className="py-3 px-4">Customer & Delivery</th>
                  <th className="py-3 px-4">Items</th>
                  <th className="py-3 px-4">Total & Payment Status</th>
                  <th className="py-3 px-4">Delivery Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0]">
                {filteredOrders.map((o) => {
                  const payBadge = getPaymentStatusBadge(o.paymentStatus);
                  return (
                    <tr key={o.id} className="align-top hover:bg-[#FCFBF7]">
                      <td className="py-3.5 px-4">
                        <div className="font-mono font-semibold text-[#0F3D2E]">{o.orderNumber}</div>
                        <div className="text-xs text-[#546A5E]">{formatOrderDate(o.createdAt)}</div>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-semibold text-[#0F3D2E]">{o.customerName}</div>
                        <div className="text-xs text-[#354B40] tabular-nums">{o.mobile}</div>
                        <div className="text-xs text-[#546A5E] mt-0.5">
                          {o.address} — PIN {o.pinCode}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#354B40] space-y-1">
                        {o.items.map((i) => (
                          <div key={i.productId}>
                            {i.name} × <strong className="tabular-nums">{i.quantity}</strong>
                          </div>
                        ))}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[#0F3D2E] tabular-nums">
                            ₹{o.totalAmount.toLocaleString('en-IN')}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold rounded border ${payBadge.cls}`}
                          >
                            {payBadge.label}
                          </span>
                        </div>
                        <div className="text-xs text-[#546A5E] mt-0.5">{o.paymentMethod}</div>
                        {o.paymentReference && (
                          <div className="text-[11px] font-mono text-[#1E684E] mt-0.5">
                            Ref: {o.paymentReference}
                          </div>
                        )}
                        <select
                          value={o.paymentStatus}
                          onChange={(e) =>
                            handleUpdateOrder(o.id, o.status, e.target.value as PaymentStatus)
                          }
                          aria-label={`Payment status for ${o.orderNumber}`}
                          className="mt-1.5 px-2 py-1 bg-[#FCFBF7] border border-[#D8CEB4] rounded text-xs text-[#0F3D2E]"
                        >
                          <option value="paid">PAID</option>
                          <option value="unpaid">UNPAID</option>
                          <option value="cod_pending">PAYMENT PENDING (COD)</option>
                          <option value="pending">PENDING</option>
                          <option value="failed">PAYMENT FAILED</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          value={o.status}
                          onChange={(e) => handleUpdateOrder(o.id, e.target.value as OrderStatus)}
                          aria-label={`Delivery status for ${o.orderNumber}`}
                          className="px-2.5 py-1.5 bg-white border border-[#D8CEB4] rounded-lg text-xs font-semibold text-[#0F3D2E]"
                        >
                          <option value="pending">Pending</option>
                          <option value="confirmed">Confirmed</option>
                          <option value="packed">Packed</option>
                          <option value="shipped">Shipped</option>
                          <option value="delivered">Delivered</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
                {filteredOrders.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-[#546A5E]">
                      No orders match your filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: CUSTOMERS */}
      {tab === 'customers' && (
        <div className="mt-6 bg-white border border-[#EAE1C8] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F5F0E1] text-xs font-semibold text-[#354B40] border-b border-[#EAE1C8]">
              <tr>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Default Address</th>
                <th className="py-3 px-4 text-right">Orders</th>
                <th className="py-3 px-4 text-right">Lifetime Spend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EAE0]">
              {customers.map((c) => (
                <tr key={c.uid} className="hover:bg-[#FCFBF7]">
                  <td className="py-3.5 px-4 font-semibold text-[#0F3D2E]">{c.name}</td>
                  <td className="py-3.5 px-4 text-xs text-[#354B40]">
                    <div>{c.email}</div>
                    {c.mobile && (
                      <div className="tabular-nums text-[#546A5E]">
                        +91 {c.mobile}{' '}
                        {c.phoneVerified && (
                          <span className="text-[#1E684E] font-semibold">· OTP Verified</span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#546A5E] max-w-xs">
                    {c.defaultAddress ? `${c.defaultAddress} (${c.defaultPinCode || ''})` : '—'}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums font-medium text-[#0F3D2E]">
                    {c.totalOrders}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums font-bold text-[#0F3D2E]">
                    ₹{(c.totalSpent || 0).toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
              {customers.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[#546A5E]">
                    No registered customer profiles yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 5: SETTINGS */}
      {tab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="mt-6 bg-white border border-[#EAE1C8] rounded-xl p-6 sm:p-8 max-w-3xl space-y-6"
        >
          <div>
            <h2 className="font-display text-xl font-semibold text-[#0F3D2E]">
              Payment & Delivery Settings
            </h2>
            <p className="text-xs text-[#546A5E] mt-1">
              Changes apply immediately across storefront checkout, shipping, and contact
              information.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex items-center gap-3 p-4 border border-[#EAE1C8] rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.codEnabled}
                onChange={(e) => setSettingsForm({...settingsForm, codEnabled: e.target.checked})}
                className="w-4 h-4 accent-[#0F3D2E]"
              />
              <div>
                <div className="text-sm font-semibold text-[#0F3D2E]">Enable Cash on Delivery</div>
                <div className="text-xs text-[#546A5E]">Show COD option at checkout</div>
              </div>
            </label>

            <label className="flex items-center gap-3 p-4 border border-[#EAE1C8] rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.onlineGatewayEnabled}
                onChange={(e) =>
                  setSettingsForm({...settingsForm, onlineGatewayEnabled: e.target.checked})
                }
                className="w-4 h-4 accent-[#0F3D2E]"
              />
              <div>
                <div className="text-sm font-semibold text-[#0F3D2E]">Online Payment Gateway</div>
                <div className="text-xs text-[#546A5E]">Allow Cards / Netbanking gateway</div>
              </div>
            </label>

            <div>
              <label className="block text-xs font-medium text-[#354B40] mb-1">Store UPI ID</label>
              <input
                type="text"
                required
                value={settingsForm.upiId}
                onChange={(e) => setSettingsForm({...settingsForm, upiId: e.target.value})}
                className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm font-mono text-[#0F3D2E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#354B40] mb-1">
                Customer Support Number (with country code)
              </label>
              <input
                type="text"
                required
                value={settingsForm.whatsappNumber}
                onChange={(e) => setSettingsForm({...settingsForm, whatsappNumber: e.target.value})}
                className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#354B40] mb-1">
                Free Shipping Threshold (₹)
              </label>
              <input
                type="number"
                min={0}
                required
                value={settingsForm.freeShippingThreshold}
                onChange={(e) =>
                  setSettingsForm({...settingsForm, freeShippingThreshold: Number(e.target.value)})
                }
                className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#354B40] mb-1">
                Standard Shipping Fee (₹)
              </label>
              <input
                type="number"
                min={0}
                required
                value={settingsForm.shippingFee}
                onChange={(e) =>
                  setSettingsForm({...settingsForm, shippingFee: Number(e.target.value)})
                }
                className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#354B40] mb-1">Store Phone</label>
              <input
                type="text"
                required
                value={settingsForm.storePhone}
                onChange={(e) => setSettingsForm({...settingsForm, storePhone: e.target.value})}
                className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#354B40] mb-1">Store Email</label>
              <input
                type="email"
                required
                value={settingsForm.storeEmail}
                onChange={(e) => setSettingsForm({...settingsForm, storeEmail: e.target.value})}
                className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#354B40] mb-1">
                Kitchen / Store Address
              </label>
              <input
                type="text"
                required
                value={settingsForm.storeAddress}
                onChange={(e) => setSettingsForm({...settingsForm, storeAddress: e.target.value})}
                className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="px-6 py-2.5 bg-[#0F3D2E] text-white text-sm font-semibold rounded-lg hover:bg-[#16513D] cursor-pointer"
          >
            {savingSettings ? 'Saving...' : 'Save Store Settings'}
          </button>
        </form>
      )}

      {/* PRODUCT ADD / EDIT MODAL */}
      {editingProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Product Editor"
        >
          <form
            onSubmit={handleSaveProduct}
            className="bg-[#FCFBF7] border border-[#EAE1C8] rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl p-6 sm:p-8 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-[#EAE1C8] pb-3">
              <h2 className="font-display text-xl font-semibold text-[#0F3D2E]">
                {isNewProduct ? 'Add New Product' : `Edit ${editingProduct.name}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#354B40] hover:bg-[#F5F0E1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#354B40] mb-1">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct({...editingProduct, name: e.target.value})}
                  placeholder="e.g. Bade Murmura Laddu"
                  className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#354B40] mb-1">
                  Pack Subtitle *
                </label>
                <input
                  type="text"
                  required
                  value={editingProduct.subtitle}
                  onChange={(e) => setEditingProduct({...editingProduct, subtitle: e.target.value})}
                  placeholder="e.g. 12 pieces per packet"
                  className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#354B40] mb-1">
                  Selling Price (₹) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={editingProduct.price}
                  onChange={(e) =>
                    setEditingProduct({...editingProduct, price: Number(e.target.value)})
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#354B40] mb-1">
                  MRP / Compare Price (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingProduct.compareAtPrice}
                  onChange={(e) =>
                    setEditingProduct({...editingProduct, compareAtPrice: Number(e.target.value)})
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#354B40] mb-1">
                  Pieces per Packet *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={editingProduct.piecesPerPack}
                  onChange={(e) =>
                    setEditingProduct({...editingProduct, piecesPerPack: Number(e.target.value)})
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#354B40] mb-1">
                  Stock Quantity *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={editingProduct.stock}
                  onChange={(e) =>
                    setEditingProduct({...editingProduct, stock: Number(e.target.value)})
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#354B40] mb-1">Category *</label>
                <input
                  type="text"
                  required
                  value={editingProduct.category}
                  onChange={(e) => setEditingProduct({...editingProduct, category: e.target.value})}
                  className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#354B40] mb-1">
                  Weight (grams)
                </label>
                <input
                  type="number"
                  min={1}
                  value={editingProduct.weightGrams}
                  onChange={(e) =>
                    setEditingProduct({...editingProduct, weightGrams: Number(e.target.value)})
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#354B40] mb-1">
                  Description *
                </label>
                <textarea
                  required
                  rows={3}
                  value={editingProduct.description}
                  onChange={(e) =>
                    setEditingProduct({...editingProduct, description: e.target.value})
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                />
              </div>

              {/* Photo Upload + URL */}
              <div className="sm:col-span-2 bg-white border border-[#EAE1C8] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="relative w-14 h-14 rounded-lg overflow-hidden bg-[#F5F0E1] border border-[#EAE1C8] shrink-0">
                      {editingProduct.imageUrl.includes('image_8f6c797d') ? (
                        <img
                          src={editingProduct.imageUrl}
                          alt="Preview"
                          referrerPolicy="no-referrer"
                          className="absolute left-0 bottom-[-6%] w-[204%] max-w-none h-auto"
                        />
                      ) : (
                        <img
                          src={editingProduct.imageUrl}
                          alt="Preview"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[#0F3D2E]">Product Photo</div>
                      <div className="text-xs text-[#546A5E]">
                        Upload JPG/PNG/WebP or paste an image path
                      </div>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#F5F0E1] text-[#0F3D2E] text-xs font-semibold rounded-lg hover:bg-[#EAE1C8] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingImage ? 'Uploading...' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleImageUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  required
                  value={editingProduct.imageUrl}
                  onChange={(e) => setEditingProduct({...editingProduct, imageUrl: e.target.value})}
                  placeholder="/assets/aistudio/..."
                  className="w-full px-3 py-1.5 bg-[#FCFBF7] border border-[#D8CEB4] rounded text-xs font-mono text-[#0F3D2E]"
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-[#0F3D2E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProduct.active}
                  onChange={(e) => setEditingProduct({...editingProduct, active: e.target.checked})}
                  className="w-4 h-4 accent-[#0F3D2E]"
                />
                <span>Visible on Storefront</span>
              </label>

              <label className="flex items-center gap-2 text-sm text-[#0F3D2E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProduct.featured}
                  onChange={(e) =>
                    setEditingProduct({...editingProduct, featured: e.target.checked})
                  }
                  className="w-4 h-4 accent-[#0F3D2E]"
                />
                <span>Featured Best Seller</span>
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[#EAE1C8]">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 border border-[#D8CEB4] rounded-lg text-sm font-medium text-[#354B40] hover:bg-[#F5F0E1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProduct || uploadingImage}
                className="px-5 py-2 bg-[#0F3D2E] text-white text-sm font-semibold rounded-lg hover:bg-[#16513D] disabled:opacity-50 cursor-pointer"
              >
                {savingProduct ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
