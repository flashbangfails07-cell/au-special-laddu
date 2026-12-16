import {ShoppingBag, Zap} from 'lucide-react';
import {useState} from 'react';
import type {Product} from '../types';

interface ProductCardProps {
  product: Product;
  onAddToCart: (product: Product) => void;
  onBuyNow: (product: Product) => void;
  onInspect: (product: Product) => void;
}

export function ProductCard({product, onAddToCart, onBuyNow, onInspect}: ProductCardProps) {
  const [imgError, setImgError] = useState(false);
  const outOfStock = product.stock <= 0;
  const isSplitBadePhoto = product.imageUrl.includes('image_8f6c797d');
  const discountPct =
    product.compareAtPrice && product.compareAtPrice > product.price
      ? Math.round(((product.compareAtPrice - product.price) / product.compareAtPrice) * 100)
      : 0;

  return (
    <article
      id={`product-${product.id}`}
      className="group bg-white border border-[#EAE1C8] rounded-xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
    >
      {/* 4:3 Studio Image Frame */}
      <button
        type="button"
        onClick={() => onInspect(product)}
        className="relative aspect-[4/3] w-full bg-[#F5F0E1] overflow-hidden cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F3D2E]"
      >
        {!imgError && product.imageUrl ? (
          isSplitBadePhoto ? (
            <img
              src={product.imageUrl}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="absolute left-0 bottom-[-6%] w-[204%] max-w-none h-auto transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <img
              src={product.imageUrl}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          )
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-[#F5F0E1] to-[#EAE1C8] text-[#0F3D2E]">
            <span className="font-display text-xl font-semibold text-center">{product.name}</span>
            <span className="text-xs text-[#4A5D52] mt-1">{product.subtitle}</span>
          </div>
        )}
      </button>

      {/* Content Body */}
      <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
        <div>
          {/* Clean Unboxed Metadata Line */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#546A5E] mb-2">
            <span className="font-medium text-[#0F3D2E]">{product.subtitle}</span>
            {product.weightGrams ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{product.weightGrams}g pack</span>
              </>
            ) : null}
            <span aria-hidden="true">·</span>
            <span className={outOfStock ? 'text-red-700 font-medium' : 'text-[#1E684E] font-medium'}>
              {outOfStock ? 'Out of Stock' : `In Stock (${product.stock})`}
            </span>
          </div>

          <a
            href={`/products/${product.id}`}
            onClick={(e) => {
              e.preventDefault();
              onInspect(product);
            }}
            className="block text-left group/title"
          >
            <h3 className="font-display text-xl font-semibold text-[#0F3D2E] group-hover/title:text-[#1E684E] transition-colors">
              {product.name}
            </h3>
          </a>

          <p className="mt-2 text-sm text-[#4A5D52] leading-relaxed line-clamp-2">
            {product.description}
          </p>
        </div>

        <div className="pt-3 border-t border-[#F0EAE0] space-y-4">
          {/* Price Row */}
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <span className="text-2xl font-bold text-[#0F3D2E] tabular-nums">
                ₹{product.price.toLocaleString('en-IN')}
              </span>
              {product.compareAtPrice && product.compareAtPrice > product.price ? (
                <span className="text-sm text-[#7A8B82] line-through tabular-nums">
                  ₹{product.compareAtPrice.toLocaleString('en-IN')}
                </span>
              ) : null}
            </div>
            {discountPct > 0 ? (
              <span className="text-xs font-semibold text-[#9A6B06]">Save {discountPct}%</span>
            ) : product.badge ? (
              <span className="text-xs font-semibold text-[#9A6B06]">{product.badge}</span>
            ) : null}
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={outOfStock}
              onClick={() => onAddToCart(product)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] border border-[#0F3D2E] text-[#0F3D2E] text-sm font-semibold rounded-lg hover:bg-[#F5F0E1] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Add to Cart</span>
            </button>
            <button
              type="button"
              disabled={outOfStock}
              onClick={() => onBuyNow(product)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#EAB308] text-[#09261C] text-sm font-bold rounded-lg hover:bg-[#D99B16] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
            >
              <Zap className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Buy Now</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
