import type {User} from 'firebase/auth';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  LogOut,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState, type FormEvent} from 'react';
import {extractIndianMobile10, logoutUser} from '../firebase';
import {
  cancelOwnOrder,
  fetchCustomerProfile,
  fetchUserOrders,
  formatOrderDate,
  markOrderPaidAfterRetry,
  saveCustomerAddresses,
  saveCustomerProfile,
} from '../services/storeService';
import type {
  Customer,
  Order,
  OrderStatus,
  PaymentStatus,
  SavedAddress,
  StoreSettings,
} from '../types';
import {CustomerAuthPanel} from './CustomerAuthPanel';

async function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window !== 'undefined' && window.Razorpay) return true;
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface OrderHistoryViewProps {
  user: User | null;
  authReady: boolean;
  settings: StoreSettings;
  onBackToShop: () => void;
}

type CustomerTab = 'orders' | 'payments' | 'profile';

const ORDER_STEPS: {key: OrderStatus; label: string}[] = [
  {key: 'pending', label: 'Pending'},
  {key: 'confirmed', label: 'Confirmed'},
  {key: 'packed', label: 'Packed'},
  {key: 'shipped', label: 'Shipped'},
  {key: 'delivered', label: 'Delivered'},
];

const STATUS_BADGE: Record<OrderStatus, {label: string; cls: string}> = {
  pending: {label: 'Pending Confirmation', cls: 'text-amber-800 bg-amber-50 border-amber-200'},
  confirmed: {label: 'Order Confirmed', cls: 'text-emerald-900 bg-emerald-50 border-emerald-200'},
  packed: {label: 'Freshly Packed', cls: 'text-teal-900 bg-teal-50 border-teal-200'},
  shipped: {label: 'In Transit', cls: 'text-sky-900 bg-sky-50 border-sky-200'},
  delivered: {label: 'Delivered', cls: 'text-[#0F3D2E] bg-[#EAE1C8]/60 border-[#D8CEB4]'},
  cancelled: {label: 'Cancelled', cls: 'text-red-800 bg-red-50 border-red-200'},
};

const PAYMENT_BADGE: Record<PaymentStatus, {label: string; cls: string}> = {
  paid: {label: 'PAID', cls: 'text-emerald-900 bg-emerald-50 border-emerald-200'},
  cod_pending: {label: 'PAYMENT PENDING', cls: 'text-amber-900 bg-amber-50 border-amber-200'},
  unpaid: {label: 'UNPAID', cls: 'text-red-800 bg-red-50 border-red-200'},
  failed: {label: 'PAYMENT FAILED', cls: 'text-red-800 bg-red-50 border-red-200'},
  pending: {label: 'PENDING', cls: 'text-[#354B40] bg-[#F5F0E1] border-[#D8CEB4]'},
};

const EMPTY_ADDRESS_FORM = {
  label: 'Home',
  recipientName: '',
  mobile: '',
  address: '',
  city: '',
  state: '',
  pinCode: '',
  isDefault: true,
};

export function OrderHistoryView({
  user,
  authReady,
  settings,
  onBackToShop,
}: OrderHistoryViewProps) {
  const [activeTab, setActiveTab] = useState<CustomerTab>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [customerProfile, setCustomerProfile] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [retryingOrderId, setRetryingOrderId] = useState<string | null>(null);
  const [sandboxRetrySheet, setSandboxRetrySheet] = useState<{
    order: Order;
    gatewayOrderId: string;
  } | null>(null);
  const [trackQuery, setTrackQuery] = useState('');

  // Customer Profile state
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profileMobile, setProfileMobile] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [profilePin, setProfilePin] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedMsg, setProfileSavedMsg] = useState('');
  const [showOtpLinkBox, setShowOtpLinkBox] = useState(false);

  // Saved Delivery Addresses state
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS_FORM);
  const [savingAddresses, setSavingAddresses] = useState(false);

  const loadOrdersAndProfile = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const [data, profile] = await Promise.all([
        fetchUserOrders(user.uid),
        fetchCustomerProfile(user.uid),
      ]);
      setOrders(data);
      setCustomerProfile(profile);
      const userPhone10 = extractIndianMobile10(user.phoneNumber);
      if (profile) {
        setProfileName(profile.name || user.displayName || '');
        setProfileEmail(
          profile.email && !profile.email.endsWith('@phone.auspecial.in')
            ? profile.email
            : user.email || '',
        );
        setProfileMobile(profile.mobile || userPhone10 || '');
        setProfileAddress(profile.defaultAddress || '');
        setProfilePin(profile.defaultPinCode || '');
        setSavedAddresses(profile.savedAddresses || []);
      } else {
        setProfileName(user.displayName || '');
        setProfileEmail(user.email || '');
        setProfileMobile(userPhone10 || '');
        setSavedAddresses([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customer account data.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authReady && user) {
      loadOrdersAndProfile();
    } else {
      setOrders([]);
      setCustomerProfile(null);
      setSavedAddresses([]);
    }
  }, [authReady, user, loadOrdersAndProfile]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    setProfileSavedMsg('');
    setError('');
    try {
      const updated = await saveCustomerProfile({
        user,
        name: profileName.trim(),
        email: profileEmail.trim() || undefined,
        mobile: profileMobile.replace(/\D/g, '').slice(-10),
        defaultAddress: profileAddress.trim(),
        defaultPinCode: profilePin.replace(/\D/g, '').slice(0, 6),
        savedAddresses,
      });
      setCustomerProfile(updated);
      setProfileSavedMsg('Profile saved.');
      setTimeout(() => setProfileSavedMsg(''), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save customer profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddSavedAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');
    const cleanMob = addressForm.mobile.replace(/\D/g, '').slice(-10);
    const cleanPin = addressForm.pinCode.replace(/\D/g, '').slice(0, 6);
    if (!/^[6-9][0-9]{9}$/.test(cleanMob)) {
      setError('Please enter a valid 10-digit Indian mobile number for this address.');
      return;
    }
    if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setError('Please enter a valid 6-digit Indian PIN code.');
      return;
    }
    if (savedAddresses.length >= 5) {
      setError('You can save up to 5 delivery addresses. Delete an old address first.');
      return;
    }

    setSavingAddresses(true);
    try {
      const newAddr: SavedAddress = {
        id: `addr_${cleanPin}_${Date.now().toString().slice(-5)}`,
        label: addressForm.label.trim() || 'Home',
        recipientName: addressForm.recipientName.trim(),
        mobile: cleanMob,
        address: addressForm.address.trim(),
        city: addressForm.city.trim() || undefined,
        state: addressForm.state.trim() || undefined,
        pinCode: cleanPin,
        isDefault: addressForm.isDefault || savedAddresses.length === 0,
      };
      const base = newAddr.isDefault
        ? savedAddresses.map((a) => ({...a, isDefault: false}))
        : [...savedAddresses];
      const nextList = [newAddr, ...base];
      const updated = await saveCustomerAddresses(user, nextList, profileName);
      setCustomerProfile(updated);
      setSavedAddresses(updated.savedAddresses || nextList);
      if (newAddr.isDefault) {
        setProfileAddress(newAddr.address);
        setProfilePin(newAddr.pinCode);
      }
      setAddressForm({
        ...EMPTY_ADDRESS_FORM,
        recipientName: profileName,
        mobile: profileMobile,
      });
      setShowAddressForm(false);
      setProfileSavedMsg('Delivery address added.');
      setTimeout(() => setProfileSavedMsg(''), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save address.');
    } finally {
      setSavingAddresses(false);
    }
  };

  const handleSetDefaultAddress = async (addrId: string) => {
    if (!user) return;
    setSavingAddresses(true);
    try {
      const next = savedAddresses.map((a) => ({...a, isDefault: a.id === addrId}));
      const updated = await saveCustomerAddresses(user, next, profileName);
      setCustomerProfile(updated);
      setSavedAddresses(updated.savedAddresses || next);
      const chosen = next.find((a) => a.id === addrId);
      if (chosen) {
        setProfileAddress(chosen.address);
        setProfilePin(chosen.pinCode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update default address.');
    } finally {
      setSavingAddresses(false);
    }
  };

  const handleDeleteAddress = async (addrId: string) => {
    if (!user) return;
    setSavingAddresses(true);
    try {
      const next = savedAddresses.filter((a) => a.id !== addrId);
      if (next.length > 0 && !next.some((a) => a.isDefault)) {
        next[0] = {...next[0], isDefault: true};
      }
      const updated = await saveCustomerAddresses(user, next, profileName);
      setCustomerProfile(updated);
      setSavedAddresses(updated.savedAddresses || next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove address.');
    } finally {
      setSavingAddresses(false);
    }
  };

  const handleCancel = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      await cancelOwnOrder(orderId);
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? {...o, status: 'cancelled'} : o)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel order.');
    } finally {
      setCancellingId(null);
    }
  };

  const handleRetryPayment = async (order: Order) => {
    setError('');
    setRetryingOrderId(order.id);
    try {
      const createRes = await fetch('/api/payments/razorpay/create-order', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          amount: order.totalAmount,
          method: 'Razorpay',
          orderNumber: order.orderNumber,
          customerMobile: order.mobile,
        }),
      });
      const gatewayData = (await createRes.json()) as {
        mode: 'razorpay' | 'sandbox';
        keyId: string;
        gatewayOrderId: string;
        orderNumber: string;
        amountPaise: number;
        error?: string;
      };
      if (!createRes.ok || !gatewayData.gatewayOrderId) {
        throw new Error(gatewayData.error || 'Could not start Razorpay retry order.');
      }

      if (gatewayData.mode === 'razorpay') {
        const loaded = await loadRazorpayCheckoutScript();
        if (!loaded || !window.Razorpay) {
          throw new Error('Could not load Razorpay Checkout script.');
        }

        const rzpResult = await new Promise<{
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }>((resolve, reject) => {
          const rzp = new window.Razorpay!({
            key: gatewayData.keyId,
            amount: gatewayData.amountPaise,
            currency: 'INR',
            name: 'AU Special Murmura Laddu',
            description: `Retry Order #${order.orderNumber}`,
            order_id: gatewayData.gatewayOrderId,
            prefill: {
              name: order.customerName,
              email: order.customerEmail,
              contact: order.mobile,
            },
            theme: {color: '#0F3D2E'},
            modal: {
              ondismiss: () =>
                reject(
                  new Error(
                    'Checkout closed before payment completed. Order remains PAYMENT FAILED.',
                  ),
                ),
            },
            handler: (resp: {
              razorpay_payment_id: string;
              razorpay_order_id: string;
              razorpay_signature: string;
            }) => resolve(resp),
          });
          rzp.on('payment.failed', () =>
            reject(new Error('Retry payment failed. Order remains PAYMENT FAILED.')),
          );
          rzp.open();
        });

        const verifyRes = await fetch('/api/payments/razorpay/verify', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            gatewayOrderId: rzpResult.razorpay_order_id || gatewayData.gatewayOrderId,
            razorpayPaymentId: rzpResult.razorpay_payment_id,
            razorpaySignature: rzpResult.razorpay_signature,
          }),
        });
        const verified = (await verifyRes.json()) as {
          verified: boolean;
          paymentReference?: string;
          error?: string;
        };
        if (!verifyRes.ok || !verified.verified || !verified.paymentReference) {
          throw new Error(verified.error || 'Signature verification failed.');
        }

        await markOrderPaidAfterRetry({
          orderId: order.id,
          paymentMethod: 'Razorpay',
          paymentReference: verified.paymentReference,
        });
        setOrders((prev) =>
          prev.map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  paymentMethod: 'Razorpay',
                  paymentStatus: 'paid',
                  paymentReference: verified.paymentReference,
                  status: 'confirmed',
                }
              : o,
          ),
        );
      } else {
        setSandboxRetrySheet({order, gatewayOrderId: gatewayData.gatewayOrderId});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry payment could not complete.');
    } finally {
      setRetryingOrderId(null);
    }
  };

  const handleSandboxRetryDecision = async (outcome: 'paid' | 'failed') => {
    if (!sandboxRetrySheet) return;
    const {order, gatewayOrderId} = sandboxRetrySheet;
    setRetryingOrderId(order.id);
    setError('');
    try {
      const verifyRes = await fetch('/api/payments/razorpay/verify', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({gatewayOrderId, simulateStatus: outcome}),
      });
      const verified = (await verifyRes.json()) as {
        verified: boolean;
        paymentReference?: string;
        error?: string;
      };
      setSandboxRetrySheet(null);
      if (!verifyRes.ok || !verified.verified || !verified.paymentReference) {
        setError(verified.error || 'Retry payment failed. Order remains PAYMENT FAILED.');
        return;
      }
      await markOrderPaidAfterRetry({
        orderId: order.id,
        paymentMethod: 'Razorpay',
        paymentReference: verified.paymentReference,
      });
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                paymentMethod: 'Razorpay',
                paymentStatus: 'paid',
                paymentReference: verified.paymentReference,
                status: 'confirmed',
              }
            : o,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry payment failed.');
    } finally {
      setRetryingOrderId(null);
    }
  };

  const displayedOrders = useMemo(() => {
    if (!trackQuery.trim()) return orders;
    const q = trackQuery.toLowerCase();
    return orders.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        o.pinCode.includes(q) ||
        o.status.toLowerCase().includes(q),
    );
  }, [orders, trackQuery]);

  const paymentSummary = useMemo(() => {
    const paidTotal = orders
      .filter((o) => o.paymentStatus === 'paid')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    const codPendingTotal = orders
      .filter((o) => o.paymentStatus === 'cod_pending' && o.status !== 'cancelled')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    const paidCount = orders.filter((o) => o.paymentStatus === 'paid').length;
    return {paidTotal, codPendingTotal, paidCount};
  }, [orders]);

  const isPhoneVerified = Boolean(
    user?.phoneNumber || customerProfile?.phoneVerified,
  );

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 min-h-[70vh]">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#EAE1C8]">
        <div>
          <button
            type="button"
            onClick={onBackToShop}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E684E] hover:text-[#0F3D2E] mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Storefront</span>
          </button>
          <h1 className="font-display text-3xl font-semibold text-[#0F3D2E]">
            Customer Account & My Orders
          </h1>
          <p className="text-sm text-[#4A5D52] mt-1">
            Manage your profile, saved Indian delivery addresses, payment history, and live order
            tracking.
          </p>
        </div>

        {user && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={loadOrdersAndProfile}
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
        )}
      </div>

      {!user ? (
        <div className="mt-10">
          <CustomerAuthPanel mode="auth" />
        </div>
      ) : (
        <>
          {/* Customer Identity Strip & Navigation Tabs */}
          <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-[#EAE1C8] rounded-xl px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-semibold text-[#0F3D2E] text-sm">
                {profileName || user.displayName || 'Customer'}
              </span>
              {user.phoneNumber && (
                <span className="inline-flex items-center gap-1 text-[#1E684E] font-medium tabular-nums">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  <span>{user.phoneNumber} (OTP Verified)</span>
                </span>
              )}
              {user.email && (
                <span className="text-[#546A5E]">{user.email}</span>
              )}
            </div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A6B06]">
              Role: Customer
            </span>
          </div>

          <div className="mt-5 flex items-center gap-1 p-1 bg-[#F5F0E1] rounded-xl overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-white text-[#0F3D2E] shadow-xs'
                  : 'text-[#4A5D52] hover:text-[#0F3D2E]'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>My Orders & Tracking ({orders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('payments')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'payments'
                  ? 'bg-white text-[#0F3D2E] shadow-xs'
                  : 'text-[#4A5D52] hover:text-[#0F3D2E]'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Payment History ({orders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'profile'
                  ? 'bg-white text-[#0F3D2E] shadow-xs'
                  : 'text-[#4A5D52] hover:text-[#0F3D2E]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Profile & Saved Addresses ({savedAddresses.length})</span>
            </button>
          </div>

          {error && (
            <div className="mt-6 bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 text-sm">
              {error}
            </div>
          )}

          {/* TAB 1: MY ORDERS & TRACKING */}
          {activeTab === 'orders' && (
            <>
              {orders.length > 0 && (
                <div className="mt-6 relative max-w-sm">
                  <Search className="w-4 h-4 text-[#546A5E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={trackQuery}
                    onChange={(e) => setTrackQuery(e.target.value)}
                    placeholder="Track by Order # (e.g. AU-123456) or PIN..."
                    className="w-full pl-10 pr-4 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] focus:outline-none focus:border-[#0F3D2E]"
                  />
                </div>
              )}

              {loading ? (
                <div className="mt-8 space-y-4">
                  {[1, 2].map((n) => (
                    <div
                      key={n}
                      className="bg-white border border-[#EAE1C8] rounded-xl p-6 animate-pulse h-36"
                    />
                  ))}
                </div>
              ) : displayedOrders.length === 0 ? (
                <div className="mt-10 bg-white border border-[#EAE1C8] rounded-2xl p-10 text-center max-w-lg mx-auto">
                  <Clock className="w-10 h-10 text-[#D99B16] mx-auto mb-3" />
                  <h2 className="font-display text-xl font-semibold text-[#0F3D2E]">
                    {orders.length === 0 ? 'No orders placed yet' : 'No matching orders found'}
                  </h2>
                  <p className="text-sm text-[#4A5D52] mt-1 mb-6">
                    {orders.length === 0
                      ? 'Explore our fresh Bade & Chhote Murmura Laddu packets to place your first order.'
                      : 'Clear the tracking search to view all your orders.'}
                  </p>
                  <button
                    type="button"
                    onClick={orders.length === 0 ? onBackToShop : () => setTrackQuery('')}
                    className="px-6 py-3 bg-[#EAB308] text-[#09261C] text-sm font-bold rounded-lg hover:bg-[#D99B16] cursor-pointer"
                  >
                    {orders.length === 0 ? 'Shop Laddus Now' : 'Show All Orders'}
                  </button>
                </div>
              ) : (
                <div className="mt-6 space-y-6">
                  {displayedOrders.map((order) => {
                    const badge = STATUS_BADGE[order.status] || STATUS_BADGE.pending;
                    const payBadge = PAYMENT_BADGE[order.paymentStatus] || PAYMENT_BADGE.pending;
                    const currentStepIdx = ORDER_STEPS.findIndex((s) => s.key === order.status);

                    return (
                      <article
                        key={order.id}
                        className="bg-white border border-[#EAE1C8] rounded-2xl overflow-hidden"
                      >
                        <div className="px-6 py-4 bg-[#F5F0E1]/60 border-b border-[#EAE1C8] flex flex-wrap items-center justify-between gap-4">
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
                            <div>
                              <span className="text-[#546A5E]">Order ID: </span>
                              <span className="font-mono font-semibold text-[#0F3D2E]">
                                {order.orderNumber}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#546A5E]">Date: </span>
                              <span className="font-medium text-[#0F3D2E]">
                                {formatOrderDate(order.createdAt)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[#546A5E]">Payment: </span>
                              <span className="font-medium text-[#0F3D2E]">
                                {order.paymentMethod}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${payBadge.cls}`}
                              >
                                {payBadge.label}
                              </span>
                            </div>
                            {order.paymentReference && (
                              <div>
                                <span className="text-[#546A5E]">Ref: </span>
                                <span className="font-mono text-[#1E684E]">
                                  {order.paymentReference}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-3">
                            <span
                              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md border ${badge.cls}`}
                            >
                              {order.status === 'cancelled' ? (
                                <XCircle className="w-3.5 h-3.5" />
                              ) : order.status === 'delivered' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <Truck className="w-3.5 h-3.5" />
                              )}
                              <span>{badge.label}</span>
                            </span>
                            <span className="text-base font-bold text-[#0F3D2E] tabular-nums">
                              ₹{order.totalAmount.toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>

                        <div className="p-6 space-y-5">
                          {/* Status Stepper (when not cancelled) */}
                          {order.status !== 'cancelled' && (
                            <div className="grid grid-cols-5 gap-2">
                              {ORDER_STEPS.map((step, idx) => {
                                const completed = idx <= currentStepIdx;
                                return (
                                  <div key={step.key} className="space-y-1.5">
                                    <div
                                      className={`h-1.5 rounded-full ${
                                        completed ? 'bg-[#0F3D2E]' : 'bg-[#EAE1C8]'
                                      }`}
                                    />
                                    <div
                                      className={`text-[11px] font-medium truncate ${
                                        completed ? 'text-[#0F3D2E]' : 'text-[#7A8B82]'
                                      }`}
                                    >
                                      {step.label}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <div className="md:col-span-2 space-y-3">
                              {order.items.map((item) => (
                                <div key={item.productId} className="flex items-center gap-3">
                                  <div className="relative w-14 h-14 rounded-lg overflow-hidden bg-[#F5F0E1] shrink-0">
                                    {item.imageUrl.includes('image_8f6c797d') ? (
                                      <img
                                        src={item.imageUrl}
                                        alt={item.name}
                                        referrerPolicy="no-referrer"
                                        className="absolute left-0 bottom-[-6%] w-[204%] max-w-none h-auto"
                                      />
                                    ) : (
                                      <img
                                        src={item.imageUrl}
                                        alt={item.name}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="text-sm font-semibold text-[#0F3D2E] truncate">
                                      {item.name}
                                    </div>
                                    <div className="text-xs text-[#546A5E]">
                                      {item.subtitle} · Qty {item.quantity} × ₹{item.price}
                                    </div>
                                  </div>
                                  <span className="text-sm font-semibold tabular-nums text-[#0F3D2E]">
                                    ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                                  </span>
                                </div>
                              ))}
                            </div>

                            <div className="bg-[#FCFBF7] border border-[#EAE1C8] rounded-xl p-4 text-xs space-y-1.5">
                              <div className="font-semibold text-[#0F3D2E]">Delivery Address</div>
                              <div className="text-[#4A5D52]">
                                {order.customerName} · {order.mobile}
                              </div>
                              <div className="text-[#4A5D52] leading-relaxed">
                                {order.address}
                                {order.city ? `, ${order.city}` : ''}
                                {order.state ? `, ${order.state}` : ''} — PIN {order.pinCode}
                              </div>
                            </div>
                          </div>

                          <div className="pt-3 border-t border-[#F0EAE0] flex flex-wrap items-center justify-between gap-3">
                            <span className="text-xs text-[#546A5E]">
                              Need help with #{order.orderNumber}? Call{' '}
                              <span className="font-medium text-[#0F3D2E] tabular-nums">
                                {settings.storePhone}
                              </span>{' '}
                              or email{' '}
                              <a
                                href={`mailto:${settings.storeEmail}`}
                                className="font-medium text-[#1E684E] hover:underline"
                              >
                                {settings.storeEmail}
                              </a>
                            </span>

                            <div className="flex flex-wrap items-center gap-2">
                              {(order.paymentStatus === 'failed' ||
                                order.paymentStatus === 'unpaid') &&
                                order.status !== 'cancelled' &&
                                settings.onlineGatewayEnabled && (
                                  <button
                                    type="button"
                                    disabled={retryingOrderId === order.id}
                                    onClick={() => handleRetryPayment(order)}
                                    className="px-3.5 py-1.5 bg-[#EAB308] text-[#09261C] text-xs font-bold rounded-lg hover:bg-[#D99B16] disabled:opacity-50 cursor-pointer"
                                  >
                                    {retryingOrderId === order.id
                                      ? 'Starting Razorpay...'
                                      : `Retry Payment · ₹${order.totalAmount.toLocaleString('en-IN')}`}
                                  </button>
                                )}

                              {order.status === 'pending' && (
                                <button
                                  type="button"
                                  disabled={cancellingId === order.id}
                                  onClick={() => handleCancel(order.id)}
                                  className="px-3.5 py-1.5 border border-red-200 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                                >
                                  {cancellingId === order.id
                                    ? 'Cancelling...'
                                    : 'Cancel Pending Order'}
                                </button>
                              )}
                            </div>
                          </div>

                          {sandboxRetrySheet?.order.id === order.id && (
                            <div className="mt-3 bg-[#FCFBF7] border border-[#0F3D2E] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                              <div>
                                <div className="font-bold text-[#0F3D2E]">
                                  Razorpay Test Mode Retry ({sandboxRetrySheet.gatewayOrderId})
                                </div>
                                <div className="text-[#4A5D52]">
                                  Verify test retry payment for ₹
                                  {order.totalAmount.toLocaleString('en-IN')}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={retryingOrderId === order.id}
                                  onClick={() => handleSandboxRetryDecision('paid')}
                                  className="px-3.5 py-1.5 bg-[#0F3D2E] text-white font-semibold rounded-lg hover:bg-[#16513D] cursor-pointer"
                                >
                                  Authorize Test Payment
                                </button>
                                <button
                                  type="button"
                                  disabled={retryingOrderId === order.id}
                                  onClick={() => handleSandboxRetryDecision('failed')}
                                  className="px-3.5 py-1.5 border border-red-300 text-red-700 font-semibold rounded-lg hover:bg-red-50 cursor-pointer"
                                >
                                  Simulate Failure
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* TAB 2: PAYMENT HISTORY */}
          {activeTab === 'payments' && (
            <div className="mt-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-[#EAE1C8] rounded-xl p-5">
                  <div className="text-xs text-[#546A5E]">Verified Online Payments</div>
                  <div className="mt-1.5 text-2xl font-bold text-[#0F3D2E] tabular-nums">
                    ₹{paymentSummary.paidTotal.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="bg-white border border-[#EAE1C8] rounded-xl p-5">
                  <div className="text-xs text-[#546A5E]">Cash on Delivery Pending</div>
                  <div className="mt-1.5 text-2xl font-bold text-[#9A6B06] tabular-nums">
                    ₹{paymentSummary.codPendingTotal.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="bg-white border border-[#EAE1C8] rounded-xl p-5">
                  <div className="text-xs text-[#546A5E]">Paid Transactions</div>
                  <div className="mt-1.5 text-2xl font-bold text-[#1E684E] tabular-nums">
                    {paymentSummary.paidCount}
                  </div>
                </div>
              </div>

              {orders.length === 0 ? (
                <div className="bg-white border border-[#EAE1C8] rounded-2xl p-10 text-center">
                  <p className="text-sm text-[#4A5D52]">
                    No payment transactions recorded yet. Payments will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="bg-white border border-[#EAE1C8] rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#F5F0E1] text-xs font-semibold text-[#354B40] border-b border-[#EAE1C8]">
                      <tr>
                        <th className="py-3 px-4">Order & Date</th>
                        <th className="py-3 px-4">Payment Method</th>
                        <th className="py-3 px-4">Transaction Reference</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Amount (INR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE0]">
                      {orders.map((o) => {
                        const payBadge = PAYMENT_BADGE[o.paymentStatus] || PAYMENT_BADGE.pending;
                        return (
                          <tr key={o.id} className="hover:bg-[#FCFBF7]">
                            <td className="py-3.5 px-4">
                              <div className="font-mono font-semibold text-[#0F3D2E]">
                                {o.orderNumber}
                              </div>
                              <div className="text-xs text-[#546A5E]">
                                {formatOrderDate(o.createdAt)}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-xs font-medium text-[#0F3D2E]">
                              {o.paymentMethod}
                            </td>
                            <td className="py-3.5 px-4 text-xs font-mono text-[#1E684E]">
                              {o.paymentReference || '—'}
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`px-2 py-0.5 text-[10px] font-bold rounded border ${payBadge.cls}`}
                              >
                                {payBadge.label}
                              </span>
                              {(o.paymentStatus === 'failed' || o.paymentStatus === 'unpaid') &&
                                o.status !== 'cancelled' &&
                                settings.onlineGatewayEnabled && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveTab('orders');
                                      handleRetryPayment(o);
                                    }}
                                    className="ml-2 text-[11px] font-semibold text-[#0F3D2E] underline cursor-pointer"
                                  >
                                    Retry
                                  </button>
                                )}
                            </td>
                            <td className="py-3.5 px-4 text-right font-bold tabular-nums text-[#0F3D2E]">
                              ₹{o.totalAmount.toLocaleString('en-IN')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CUSTOMER PROFILE & SAVED DELIVERY ADDRESSES */}
          {activeTab === 'profile' && (
            <div className="mt-6 space-y-6">
              {/* Customer Profile Form */}
              <form
                onSubmit={handleSaveProfile}
                className="bg-white border border-[#EAE1C8] rounded-2xl p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#0F3D2E] flex items-center gap-2">
                      <UserCheck className="w-5 h-5 text-[#1E684E]" />
                      <span>Customer Profile</span>
                    </h2>
                    <p className="text-xs text-[#546A5E] mt-0.5">
                      Used to pre-fill your checkout details automatically.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {profileSavedMsg && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E684E]">
                        <Check className="w-3.5 h-3.5" />
                        {profileSavedMsg}
                      </span>
                    )}
                    {!isPhoneVerified && (
                      <button
                        type="button"
                        onClick={() => setShowOtpLinkBox((prev) => !prev)}
                        className="px-3 py-1.5 border border-[#0F3D2E] text-[#0F3D2E] text-xs font-semibold rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
                      >
                        {showOtpLinkBox ? 'Close OTP Verification' : 'Verify Mobile via OTP'}
                      </button>
                    )}
                  </div>
                </div>

                {showOtpLinkBox && !isPhoneVerified && (
                  <div className="pt-2">
                    <CustomerAuthPanel
                      mode="link"
                      linkUser={user}
                      compact
                      onSuccess={() => {
                        setShowOtpLinkBox(false);
                        loadOrdersAndProfile();
                      }}
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#354B40] mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      placeholder="Full Name"
                      className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#354B40] mb-1">
                      Email Address (optional)
                    </label>
                    <input
                      type="email"
                      value={profileEmail}
                      onChange={(e) => setProfileEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#354B40] mb-1">
                      10-Digit Mobile Number{' '}
                      {isPhoneVerified && (
                        <span className="text-[#1E684E] font-semibold">(OTP Verified)</span>
                      )}
                    </label>
                    <input
                      type="tel"
                      maxLength={10}
                      value={profileMobile}
                      onChange={(e) =>
                        setProfileMobile(e.target.value.replace(/\D/g, '').slice(0, 10))
                      }
                      placeholder="10-digit Mobile Number"
                      className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#354B40] mb-1">
                      Default 6-Digit PIN Code
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={profilePin}
                      onChange={(e) => setProfilePin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit PIN Code"
                      className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#354B40] mb-1">
                      Default Delivery Address
                    </label>
                    <input
                      type="text"
                      value={profileAddress}
                      onChange={(e) => setProfileAddress(e.target.value)}
                      placeholder="House/Flat No., Street, Landmark, City"
                      className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2.5 bg-[#0F3D2E] text-white text-xs font-semibold rounded-lg hover:bg-[#16513D] cursor-pointer"
                >
                  {savingProfile ? 'Saving...' : 'Save Customer Profile'}
                </button>
              </form>

              {/* Saved Delivery Addresses Book (max 5) */}
              <div className="bg-white border border-[#EAE1C8] rounded-2xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#0F3D2E]">
                      Saved Delivery Addresses ({savedAddresses.length}/5)
                    </h2>
                    <p className="text-xs text-[#546A5E] mt-0.5">
                      Pick any saved address in one tap during checkout.
                    </p>
                  </div>
                  {savedAddresses.length < 5 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddressForm({
                          ...EMPTY_ADDRESS_FORM,
                          recipientName: profileName,
                          mobile: profileMobile,
                        });
                        setShowAddressForm((p) => !p);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#EAB308] text-[#09261C] text-xs font-bold rounded-lg hover:bg-[#D99B16] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{showAddressForm ? 'Cancel' : 'Add New Address'}</span>
                    </button>
                  )}
                </div>

                {showAddressForm && (
                  <form
                    onSubmit={handleAddSavedAddress}
                    className="bg-[#FCFBF7] border border-[#EAE1C8] rounded-xl p-5 space-y-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium text-[#354B40] mb-1">
                          Address Label *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={40}
                          value={addressForm.label}
                          onChange={(e) => setAddressForm({...addressForm, label: e.target.value})}
                          placeholder="Home / Office / Parents"
                          className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#354B40] mb-1">
                          Recipient Full Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={addressForm.recipientName}
                          onChange={(e) =>
                            setAddressForm({...addressForm, recipientName: e.target.value})
                          }
                          placeholder="Full Name"
                          className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#354B40] mb-1">
                          Mobile Number (10 digits) *
                        </label>
                        <input
                          type="tel"
                          required
                          maxLength={10}
                          value={addressForm.mobile}
                          onChange={(e) =>
                            setAddressForm({
                              ...addressForm,
                              mobile: e.target.value.replace(/\D/g, '').slice(0, 10),
                            })
                          }
                          placeholder="9876543210"
                          className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#354B40] mb-1">
                          PIN Code (6 digits) *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={6}
                          value={addressForm.pinCode}
                          onChange={(e) =>
                            setAddressForm({
                              ...addressForm,
                              pinCode: e.target.value.replace(/\D/g, '').slice(0, 6),
                            })
                          }
                          placeholder="302006"
                          className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm tabular-nums text-[#0F3D2E]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-[#354B40] mb-1">
                          Full Street Address *
                        </label>
                        <input
                          type="text"
                          required
                          value={addressForm.address}
                          onChange={(e) =>
                            setAddressForm({...addressForm, address: e.target.value})
                          }
                          placeholder="House/Flat No., Street, Landmark, Area"
                          className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#354B40] mb-1">City</label>
                        <input
                          type="text"
                          value={addressForm.city}
                          onChange={(e) => setAddressForm({...addressForm, city: e.target.value})}
                          placeholder="City"
                          className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#354B40] mb-1">
                          State
                        </label>
                        <input
                          type="text"
                          value={addressForm.state}
                          onChange={(e) => setAddressForm({...addressForm, state: e.target.value})}
                          placeholder="State"
                          className="w-full px-3 py-2 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E]"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-[#0F3D2E] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={addressForm.isDefault}
                        onChange={(e) =>
                          setAddressForm({...addressForm, isDefault: e.target.checked})
                        }
                        className="w-4 h-4 accent-[#0F3D2E]"
                      />
                      <span>Set as my default delivery address</span>
                    </label>

                    <button
                      type="submit"
                      disabled={savingAddresses}
                      className="px-5 py-2 bg-[#0F3D2E] text-white text-xs font-semibold rounded-lg hover:bg-[#16513D] cursor-pointer"
                    >
                      {savingAddresses ? 'Saving Address...' : 'Save Address'}
                    </button>
                  </form>
                )}

                {savedAddresses.length === 0 ? (
                  <p className="text-xs text-[#546A5E]">
                    No saved delivery addresses yet. Add your Home or Office address for 1-tap
                    checkout.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {savedAddresses.map((addr) => (
                      <div
                        key={addr.id}
                        className={`p-4 rounded-xl border space-y-2 ${
                          addr.isDefault
                            ? 'border-[#0F3D2E] bg-[#F5F0E1]/50'
                            : 'border-[#EAE1C8] bg-[#FCFBF7]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-[#0F3D2E]">
                              {addr.label}
                            </span>
                            {addr.isDefault && (
                              <span className="text-[10px] font-bold text-[#1E684E] uppercase">
                                Default
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {!addr.isDefault && (
                              <button
                                type="button"
                                disabled={savingAddresses}
                                onClick={() => handleSetDefaultAddress(addr.id)}
                                className="text-[11px] font-semibold text-[#1E684E] hover:underline cursor-pointer"
                              >
                                Set Default
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={savingAddresses}
                              onClick={() => handleDeleteAddress(addr.id)}
                              aria-label={`Delete ${addr.label} address`}
                              className="p-1 text-red-700 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="text-sm font-semibold text-[#0F3D2E]">
                          {addr.recipientName}
                        </div>
                        <div className="text-xs text-[#354B40] leading-relaxed">
                          {addr.address}
                          {addr.city ? `, ${addr.city}` : ''}
                          {addr.state ? `, ${addr.state}` : ''} — PIN{' '}
                          <span className="tabular-nums font-medium">{addr.pinCode}</span>
                        </div>
                        <div className="text-xs text-[#546A5E] tabular-nums">
                          Mobile: +91 {addr.mobile}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
