import type {User} from 'firebase/auth';
import {
  ChevronDown,
  Lock,
  LogIn,
  Menu,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  UserCheck,
  X,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {BRAND_IMAGES} from '../data/defaultCatalog';
import type {AppView} from '../types';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView, sectionId?: string) => void;
  cartCount: number;
  onOpenCart: () => void;
  user: User | null;
  isAdmin: boolean;
}

export function Navbar({
  activeView,
  onNavigate,
  cartCount,
  onOpenCart,
  user,
  isAdmin,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loginMenuOpen, setLoginMenuOpen] = useState(false);
  const loginDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (loginDropdownRef.current && !loginDropdownRef.current.contains(e.target as Node)) {
        setLoginMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLoginMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleLinkClick = (view: AppView, sectionId?: string) => {
    setMobileMenuOpen(false);
    setLoginMenuOpen(false);
    onNavigate(view, sectionId);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FCFBF7]/95 backdrop-blur-md border-b border-[#EAE1C8]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 md:gap-6">
        {/* Zone 1: Single-line Brand Lockup */}
        <button
          type="button"
          onClick={() => handleLinkClick('storefront', 'hero')}
          className="flex items-center gap-2.5 sm:gap-3 text-left shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F3D2E] rounded-lg py-1"
        >
          <img
            src={BRAND_IMAGES.logo}
            alt="AU Special Murmura Laddu Logo"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-full object-cover border border-[#D99B16]/60 shrink-0"
          />
          <span className="font-display text-sm sm:text-lg font-semibold tracking-tight text-[#0F3D2E] whitespace-nowrap shrink-0">
            AU Special Murmura Laddu
          </span>
        </button>

        {/* Zone 2: Concise single-line navigation links (Admin link hidden from customers) */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#354B40]"
        >
          <button
            type="button"
            onClick={() => handleLinkClick('storefront', 'shop')}
            className="whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 border-transparent hover:border-[#D99B16] hover:text-[#0F3D2E] transition-colors"
          >
            Shop
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('storefront', 'about')}
            className="whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 border-transparent hover:border-[#D99B16] hover:text-[#0F3D2E] transition-colors"
          >
            About
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('storefront', 'reviews')}
            className="whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 border-transparent hover:border-[#D99B16] hover:text-[#0F3D2E] transition-colors"
          >
            Reviews
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('orders')}
            className={`whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 transition-colors ${
              activeView === 'orders'
                ? 'border-[#D99B16] text-[#0F3D2E] font-semibold'
                : 'border-transparent hover:border-[#D99B16] hover:text-[#0F3D2E]'
            }`}
          >
            My Account
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleLinkClick('admin')}
              className={`whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 transition-colors ${
                activeView === 'admin'
                  ? 'border-[#D99B16] text-[#0F3D2E] font-semibold'
                  : 'border-transparent hover:border-[#D99B16] hover:text-[#0F3D2E]'
              }`}
            >
              Admin Dashboard
            </button>
          )}
        </nav>

        {/* Zone 3: Login Menu (Customer Login / Admin Login), Cart CTA & Mobile Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          {!user ? (
            <div ref={loginDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setLoginMenuOpen((prev) => !prev)}
                aria-expanded={loginMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[40px] border border-[#0F3D2E] bg-white text-[#0F3D2E] text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#F5F0E1] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D99B16]"
              >
                <LogIn className="w-4 h-4 text-[#0F3D2E]" aria-hidden="true" />
                <span>Login</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${loginMenuOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {loginMenuOpen && (
                <div
                  role="menu"
                  aria-label="Choose Login Type"
                  className="absolute right-0 mt-2 w-72 bg-white border border-[#EAE1C8] rounded-xl shadow-xl p-2 space-y-1.5 z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleLinkClick('orders')}
                    className="w-full flex items-start gap-3 p-3 rounded-lg text-left hover:bg-[#F5F0E1] transition-colors cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-[#0F3D2E] text-[#F4CB4D] flex items-center justify-center shrink-0">
                      <Smartphone className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-[#0F3D2E]">Customer Login</div>
                      <div className="text-xs text-[#546A5E]">
                        Mobile OTP or Google · Orders & Addresses
                      </div>
                    </div>
                  </button>

                  <div className="border-t border-[#F0EAE0]" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleLinkClick('admin')}
                    className="w-full flex items-start gap-3 p-3 rounded-lg text-left hover:bg-[#F5F0E1] transition-colors cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-[#EAB308] text-[#09261C] flex items-center justify-center shrink-0">
                      <Lock className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-[#0F3D2E]">Admin Login</div>
                      <div className="text-xs text-[#546A5E]">
                        Store Admin Email & Password Portal
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          ) : isAdmin ? (
            <button
              type="button"
              onClick={() => handleLinkClick('admin')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] border border-[#0F3D2E] bg-[#F5F0E1] text-[#0F3D2E] text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#EAE1C8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#1E684E]" aria-hidden="true" />
              <span>Admin</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleLinkClick('orders')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] border border-[#D8CEB4] bg-white text-[#0F3D2E] text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#F5F0E1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserCheck className="w-4 h-4 text-[#1E684E]" aria-hidden="true" />
              <span>My Account</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open shopping cart with ${cartCount} items`}
            className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 min-h-[40px] bg-[#0F3D2E] text-white text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#16513D] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D99B16]"
          >
            <ShoppingBag className="w-4 h-4 text-[#F4CB4D]" aria-hidden="true" />
            <span>Cart</span>
            <span className="tabular-nums text-[#F4CB4D]">({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#0F3D2E] hover:bg-[#F5F0E1] transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-[#EAE1C8] bg-[#FCFBF7] px-4 py-3 space-y-1">
          <button
            type="button"
            onClick={() => handleLinkClick('storefront', 'shop')}
            className="w-full text-left px-3 py-3 text-sm font-medium text-[#0F3D2E] rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
          >
            Shop Laddus
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('storefront', 'about')}
            className="w-full text-left px-3 py-3 text-sm font-medium text-[#0F3D2E] rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
          >
            About AU Special
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('storefront', 'reviews')}
            className="w-full text-left px-3 py-3 text-sm font-medium text-[#0F3D2E] rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
          >
            Customer Reviews
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('storefront', 'contact')}
            className="w-full text-left px-3 py-3 text-sm font-medium text-[#0F3D2E] rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
          >
            Contact Us
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('orders')}
            className="w-full text-left px-3 py-3 text-sm font-medium text-[#0F3D2E] rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
          >
            {user && !isAdmin ? 'My Account & Orders' : 'Customer Account & Orders'}
          </button>

          {!user && (
            <div className="pt-2 mt-2 border-t border-[#EAE1C8] grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleLinkClick('orders')}
                className="flex items-center justify-center gap-2 py-2.5 px-3 bg-[#0F3D2E] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5 text-[#F4CB4D]" />
                <span>Customer Login</span>
              </button>
              <button
                type="button"
                onClick={() => handleLinkClick('admin')}
                className="flex items-center justify-center gap-2 py-2.5 px-3 bg-[#EAB308] text-[#09261C] text-xs font-bold rounded-lg cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Admin Login</span>
              </button>
            </div>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => handleLinkClick('admin')}
              className="w-full text-left px-3 py-3 text-sm font-semibold text-[#0F3D2E] bg-[#F5F0E1] rounded-lg cursor-pointer"
            >
              Admin Dashboard
            </button>
          )}
        </div>
      )}
    </header>
  );
}
