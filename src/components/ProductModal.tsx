import {Minus, Plus, ShieldCheck, ShoppingBag, Truck, X, Zap} from 'lucide-react';
import {useState} from 'react';
import type {Product} from '../types';

interface ProductModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number) => void;
  onBuyNow: (product: Product, quantity: number) => void;
}

export function ProductModal({product, onClose, onAddToCart, onBuyNow}: ProductModalProps) {
  const [quantity, setQuantity] = useState(1);

  if (!product) return null;

  const outOfStock = product.stock <= 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="bg-[#FCFBF7] border border-[#EAE1C8] rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="grid grid-cols-1 md:grid-cols-2">
          <div className="relative bg-[#F5F0E1] aspect-[4/3] md:aspect-auto md:h-full overflow-hidden">
            <img
              src={product.imageUrl}
              alt={product.name}
              referrerPolicy="no-referrer"
              className={
                product.imageUrl.includes('image_8f6c797d')
                  ? 'w-[202%] max-w-none h-full object-cover object-left'
                  : 'w-full h-full object-cover'
              }
            />
          </div>

          <div className="p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#546A5E] mb-1.5">
                    <span>{product.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{product.subtitle}</span>
                  </div>
                  <h2
                    id="product-modal-title"
                    className="font-display text-2xl sm:text-3xl font-semibold text-[#0F3D2E]"
                  >
                    {product.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close product details"
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-[#354B40] hover:bg-[#F5F0E1] cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-4 flex items-baseline gap-3">
                <span className="text-3xl font-bold text-[#0F3D2E] tabular-nums">
                  ₹{product.price.toLocaleString('en-IN')}
                </span>
                {product.compareAtPrice && product.compareAtPrice > product.price ? (
                  <span className="text-base text-[#7A8B82] line-through tabular-nums">
                    ₹{product.compareAtPrice.toLocaleString('en-IN')}
                  </span>
                ) : null}
              </div>

              <p className="mt-4 text-sm text-[#4A5D52] leading-relaxed">{product.description}</p>

              <div className="mt-5 pt-4 border-t border-[#EAE1C8] space-y-2 text-xs text-[#354B40]">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#1E684E] shrink-0" />
                  <span>100% Pure Organic Jaggery · No Refined Sugar · No Preservatives</span>
                </div>
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#1E684E] shrink-0" />
                  <span>Airtight moisture-lock packing · Pan-India delivery in 2–6 days</span>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#0F3D2E]">Quantity (Packets)</span>
                <div className="inline-flex items-center border border-[#D8CEB4] rounded-lg bg-white">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-10 h-10 flex items-center justify-center text-[#0F3D2E] hover:bg-[#F5F0E1] cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center text-sm font-semibold tabular-nums text-[#0F3D2E]">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((q) => Math.min(Math.max(1, product.stock), q + 1))}
                    className="w-10 h-10 flex items-center justify-center text-[#0F3D2E] hover:bg-[#F5F0E1] cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => {
                    onAddToCart(product, quantity);
                    onClose();
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] border border-[#0F3D2E] text-[#0F3D2E] text-sm font-semibold rounded-lg hover:bg-[#F5F0E1] disabled:opacity-50 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Add to Cart</span>
                </button>
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => {
                    onBuyNow(product, quantity);
                    onClose();
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] bg-[#EAB308] text-[#09261C] text-sm font-bold rounded-lg hover:bg-[#D99B16] disabled:opacity-50 cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  <span>Buy Now</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
