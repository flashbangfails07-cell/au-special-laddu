import {ArrowRight, Minus, Plus, ShoppingBag, Trash2, X} from 'lucide-react';
import type {CartItem, StoreSettings} from '../types';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  settings: StoreSettings;
  onClose: () => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onCheckout: () => void;
}

export function CartDrawer({
  open,
  items,
  settings,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onCheckout,
}: CartDrawerProps) {
  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const qualifiesFree = subtotal >= settings.freeShippingThreshold && subtotal > 0;
  const shippingFee = subtotal === 0 || qualifiesFree ? 0 : settings.shippingFee;
  const total = subtotal + shippingFee;
  const amountToFree = Math.max(0, settings.freeShippingThreshold - subtotal);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping Cart">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} />

      <aside className="relative z-10 w-full max-w-md bg-[#FCFBF7] h-full flex flex-col shadow-2xl border-l border-[#EAE1C8]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#EAE1C8] flex items-center justify-between bg-white">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#0F3D2E]" />
            <h2 className="font-display text-xl font-semibold text-[#0F3D2E]">Your Shopping Cart</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#354B40] hover:bg-[#F5F0E1] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free Shipping Progress */}
        {items.length > 0 && (
          <div className="px-6 py-3 bg-[#F5F0E1] border-b border-[#EAE1C8] text-xs text-[#0F3D2E]">
            {qualifiesFree ? (
              <span className="font-semibold text-[#1E684E]">
                You unlocked FREE pan-India shipping on this order!
              </span>
            ) : (
              <span>
                Add <strong className="tabular-nums">₹{amountToFree.toLocaleString('en-IN')}</strong>{' '}
                more for free delivery across India.
              </span>
            )}
          </div>
        )}

        {/* Items List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <div className="w-16 h-16 rounded-full bg-[#F5F0E1] flex items-center justify-center mb-4">
                <ShoppingBag className="w-7 h-7 text-[#0F3D2E]" />
              </div>
              <h3 className="font-display text-lg font-semibold text-[#0F3D2E]">Your cart is empty</h3>
              <p className="text-sm text-[#4A5D52] mt-1 max-w-xs">
                Add crispy Bade or Chhote Murmura Laddu packets to begin your order.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.productId}
                className="flex gap-4 bg-white border border-[#EAE1C8] rounded-xl p-3.5"
              >
                <div className="relative w-20 h-20 rounded-lg overflow-hidden bg-[#F5F0E1] shrink-0">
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
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm text-[#0F3D2E] truncate">{item.name}</h3>
                      <p className="text-xs text-[#546A5E]">{item.subtitle}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.productId)}
                      aria-label={`Remove ${item.name}`}
                      className="text-[#7A8B82] hover:text-red-700 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between mt-3">
                    <div className="inline-flex items-center border border-[#D8CEB4] rounded-lg">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${item.name}`}
                        onClick={() => onUpdateQty(item.productId, -1)}
                        className="w-8 h-8 flex items-center justify-center text-[#0F3D2E] hover:bg-[#F5F0E1] cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center text-xs font-semibold tabular-nums text-[#0F3D2E]">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${item.name}`}
                        onClick={() => onUpdateQty(item.productId, 1)}
                        className="w-8 h-8 flex items-center justify-center text-[#0F3D2E] hover:bg-[#F5F0E1] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="font-bold text-sm text-[#0F3D2E] tabular-nums">
                      ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Summary Footer */}
        {items.length > 0 && (
          <div className="p-6 bg-white border-t border-[#EAE1C8] space-y-4">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-[#4A5D52]">
                <span>Subtotal</span>
                <span className="tabular-nums font-medium text-[#0F3D2E]">
                  ₹{subtotal.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between text-[#4A5D52]">
                <span>Shipping</span>
                <span className="tabular-nums font-medium text-[#0F3D2E]">
                  {shippingFee === 0 ? 'FREE' : `₹${shippingFee.toLocaleString('en-IN')}`}
                </span>
              </div>
              <div className="pt-2 border-t border-[#EAE1C8] flex justify-between text-base font-bold text-[#0F3D2E]">
                <span>Total Amount</span>
                <span className="tabular-nums">₹{total.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onCheckout}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 min-h-[48px] bg-[#0F3D2E] text-white text-sm font-semibold rounded-lg hover:bg-[#16513D] transition-colors cursor-pointer"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4 text-[#F4CB4D]" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
