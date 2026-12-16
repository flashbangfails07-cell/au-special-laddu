import {onAuthStateChanged, type User} from 'firebase/auth';
import {
  ArrowRight,
  Award,
  Check,
  Flame,
  Heart,
  Instagram,
  Mail,
  MapPin,
  PackageCheck,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  X,
  Youtube,
  Facebook,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useCallback, useEffect, useMemo, useState, type FormEvent} from 'react';
import {AdminDashboard} from './components/AdminDashboard';
import {CartDrawer} from './components/CartDrawer';
import {CheckoutModal} from './components/CheckoutModal';
import {ErrorBoundary} from './components/ErrorBoundary';
import {Navbar} from './components/Navbar';
import {OrderHistoryView} from './components/OrderHistoryView';
import {PolicyModal} from './components/PolicyModal';
import {ProductCard} from './components/ProductCard';
import {ProductModal} from './components/ProductModal';
import {
  BRAND_IMAGES,
  DEFAULT_PRODUCTS,
  DEFAULT_REVIEWS,
  DEFAULT_STORE_SETTINGS,
} from './data/defaultCatalog';
import {auth, signInWithGoogle} from './firebase';
import {
  checkIsAdmin,
  fetchActiveProducts,
  fetchReviews,
  fetchStoreSettings,
  submitReview,
  syncCustomerOnAuth,
} from './services/storeService';
import type {AppView, CartItem, PolicyKey, Product, Review, StoreSettings} from './types';

const CART_STORAGE_KEY = 'au_special_cart_v1';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('storefront');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [products, setProducts] = useState<Product[]>(DEFAULT_PRODUCTS);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [reviews, setReviews] = useState<Review[]>(DEFAULT_REVIEWS);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [inspectProduct, setInspectProduct] = useState<Product | null>(null);
  const [activePolicy, setActivePolicy] = useState<PolicyKey | null>(null);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);

  // Search & category filter
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  // Toast feedback
  const [toast, setToast] = useState<string>('');

  // Review composer
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewForm, setReviewForm] = useState({
    authorName: '',
    city: '',
    rating: 5,
    productName: 'AU Special Bade Murmura Laddu (12 Pieces)',
    comment: '',
  });
  const [submittingReview, setSubmittingReview] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  }, []);

  // Auth subscription with server-side Admin check & automatic Customer role sync
  const refreshAdminCheck = useCallback(async (targetUser?: User | null): Promise<boolean> => {
    const activeUser = targetUser !== undefined ? targetUser : auth.currentUser;
    if (!activeUser) {
      setIsAdmin(false);
      return false;
    }
    const adminFlag = await checkIsAdmin(activeUser);
    setIsAdmin(adminFlag);
    return adminFlag;
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        const adminFlag = await refreshAdminCheck(u);
        if (!adminFlag) {
          syncCustomerOnAuth(u).catch(() => {
            // Non-blocking customer profile sync
          });
        }
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [refreshAdminCheck]);

  const loadStoreData = useCallback(async () => {
    try {
      const [liveProducts, liveSettings, liveReviews] = await Promise.all([
        fetchActiveProducts(),
        fetchStoreSettings(),
        fetchReviews(),
      ]);
      if (liveProducts.length > 0) {
        setProducts(liveProducts);
      } else {
        setProducts(DEFAULT_PRODUCTS);
      }
      setSettings(liveSettings);
      if (liveReviews.length > 0) {
        setReviews([...liveReviews, ...DEFAULT_REVIEWS]);
      }
    } catch {
      // Fallback safely to default catalog when offline
    }
  }, []);

  useEffect(() => {
    loadStoreData();
  }, [loadStoreData]);

  // Sync /admin, /account, /orders, and crawlable /products/:id routes & handle browser back/forward
  useEffect(() => {
    const syncFromPath = () => {
      const path = window.location.pathname;
      if (path === '/admin' || path === '/admin/') {
        setActiveView('admin');
        setInspectProduct(null);
        return;
      }
      if (path === '/account' || path === '/account/' || path === '/orders' || path === '/orders/') {
        setActiveView('orders');
        setInspectProduct(null);
        return;
      }
      setActiveView('storefront');
      const match = path.match(/^\/products\/([^/]+)\/?$/);
      if (match) {
        const slug = decodeURIComponent(match[1]);
        const found = products.find((p) => p.id === slug);
        if (found) {
          setInspectProduct(found);
          return;
        }
      }
      if (path === '/') {
        setInspectProduct(null);
      }
    };
    syncFromPath();
    window.addEventListener('popstate', syncFromPath);
    return () => window.removeEventListener('popstate', syncFromPath);
  }, [products]);

  const openProductDetail = useCallback((product: Product) => {
    setInspectProduct(product);
    const targetPath = `/products/${product.id}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  const closeProductDetail = useCallback(() => {
    setInspectProduct(null);
    if (window.location.pathname.startsWith('/products/')) {
      window.history.pushState({}, '', '/');
    }
  }, []);

  // Keep canonical, OpenGraph URLs, title, description, and Schema.org Product JSON-LD fresh
  useEffect(() => {
    const origin = window.location.origin;
    const currentUrl = origin + window.location.pathname;

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = currentUrl;

    let ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (!ogUrl) {
      ogUrl = document.createElement('meta');
      ogUrl.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrl);
    }
    ogUrl.content = currentUrl;

    const defaultTitle = 'AU Special Murmura Laddu — Bade ₹159 & Chhote ₹99';
    const defaultDesc =
      'Buy AU Special Murmura Laddu online: Bade Murmura Laddu (12 pcs) ₹159 & Chhote Murmura Laddu (30 pcs) ₹99. Homemade with pure jaggery, pan-India delivery.';

    const pageTitle = inspectProduct
      ? `${inspectProduct.name} (${inspectProduct.subtitle}) — ₹${inspectProduct.price} | AU Special Murmura Laddu`
      : defaultTitle;
    const pageDesc = inspectProduct ? inspectProduct.description : defaultDesc;

    document.title = pageTitle;
    document.querySelector('meta[name="description"]')?.setAttribute('content', pageDesc);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', pageTitle);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', pageDesc);

    const ldEl = document.getElementById('static-seo-jsonld');
    if (ldEl) {
      const schemaGraph = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Store',
            name: 'AU Special Murmura Laddu',
            url: origin,
            slogan: 'Chhota Sa Laddu, Badi Khushi',
            logo: `${origin}${BRAND_IMAGES.logo}`,
            image: `${origin}${BRAND_IMAGES.hero}`,
            telephone: settings.storePhone,
            email: settings.storeEmail,
            priceRange: '₹99 - ₹159',
            address: {
              '@type': 'PostalAddress',
              streetAddress: settings.storeAddress,
              addressCountry: 'IN',
            },
          },
          {
            '@type': 'ItemList',
            name: 'AU Special Murmura Laddu Products',
            itemListElement: products.map((p, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              item: {
                '@type': 'Product',
                name: p.name,
                sku: p.id,
                category: p.category || 'Indian Sweets / Murmura Laddu',
                description: p.description,
                image: p.imageUrl.startsWith('http') ? p.imageUrl : `${origin}${p.imageUrl}`,
                url: `${origin}/products/${p.id}`,
                brand: {
                  '@type': 'Brand',
                  name: 'AU Special Murmura Laddu',
                },
                offers: {
                  '@type': 'Offer',
                  priceCurrency: 'INR',
                  price: String(p.price),
                  availability:
                    p.stock > 0
                      ? 'https://schema.org/InStock'
                      : 'https://schema.org/OutOfStock',
                  itemCondition: 'https://schema.org/NewCondition',
                  url: `${origin}/products/${p.id}`,
                },
                aggregateRating: {
                  '@type': 'AggregateRating',
                  ratingValue: '4.9',
                  reviewCount: index === 0 ? '128' : '146',
                },
              },
            })),
          },
        ],
      };
      ldEl.textContent = JSON.stringify(schemaGraph);
    }
  }, [products, settings, inspectProduct]);

  // Persist cart to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota error
    }
  }, [cart]);

  const handleNavigate = (view: AppView, sectionId?: string) => {
    setActiveView(view);
    const targetPath = view === 'admin' ? '/admin' : view === 'orders' ? '/account' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    if (view === 'storefront' && sectionId) {
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({behavior: 'smooth'});
      }, 40);
    } else {
      window.scrollTo({top: 0, behavior: 'smooth'});
    }
  };

  const addToCart = (product: Product, quantity = 1) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id
            ? {...i, quantity: Math.min(product.stock || 99, i.quantity + quantity), price: product.price}
            : i,
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          subtitle: product.subtitle,
          price: product.price,
          quantity,
          imageUrl: product.imageUrl,
        },
      ];
    });
    showToast(`Added ${product.name} to cart`);
  };

  const handleBuyNow = (product: Product, quantity = 1) => {
    addToCart(product, quantity);
    setCartOpen(false);
    setCheckoutOpen(true);
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.productId === productId ? {...i, quantity: i.quantity + delta} : i))
        .filter((i) => i.quantity > 0),
    );
  };

  const removeCartItem = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  };

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.subtitle.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, categoryFilter, searchQuery]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setSubmittingReview(true);
    try {
      await submitReview(reviewForm);
      setShowReviewForm(false);
      setReviewForm({
        authorName: '',
        city: '',
        rating: 5,
        productName: products[0]?.name || 'AU Special Bade Murmura Laddu (12 Pieces)',
        comment: '',
      });
      await loadStoreData();
      showToast('Thank you! Your review has been published.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not post review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#FCFBF7] text-[#112A1F]">
        {/* Slim Dismissible Announcement Strip */}
        {!announcementDismissed && activeView === 'storefront' && (
          <div className="bg-[#09261C] text-[#F5F0E1] text-xs py-2 px-4 flex items-center justify-center relative">
            <p className="text-center pr-6 truncate">
              Free pan-India shipping above ₹{settings.freeShippingThreshold.toLocaleString('en-IN')}{' '}
              <span aria-hidden="true">·</span> Fresh organic jaggery batches rolled daily
            </p>
            <button
              type="button"
              onClick={() => setAnnouncementDismissed(true)}
              aria-label="Dismiss announcement"
              className="absolute right-3 text-white/70 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Strict 3-Zone Top Navigation */}
        <Navbar
          activeView={activeView}
          onNavigate={handleNavigate}
          cartCount={cartCount}
          onOpenCart={() => setCartOpen(true)}
          user={user}
          isAdmin={isAdmin}
        />

        <main className="flex-1">
          {activeView === 'orders' ? (
            <OrderHistoryView
              user={user}
              authReady={authReady}
              settings={settings}
              onBackToShop={() => handleNavigate('storefront', 'shop')}
            />
          ) : activeView === 'admin' ? (
            <AdminDashboard
              user={user}
              isAdmin={isAdmin}
              authReady={authReady}
              settings={settings}
              onSettingsUpdated={setSettings}
              onCatalogUpdated={loadStoreData}
              onRefreshAdminCheck={() => refreshAdminCheck(auth.currentUser)}
              onGoToCustomerAccount={() => handleNavigate('orders')}
              onBackToShop={() => handleNavigate('storefront', 'shop')}
            />
          ) : (
            <>
              {/* HERO SECTION */}
              <section id="hero" className="bg-[#0F3D2E] text-white overflow-hidden">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                    <motion.div
                      initial={{opacity: 0, y: 12}}
                      animate={{opacity: 1, y: 0}}
                      transition={{duration: 0.45}}
                      className="lg:col-span-6 flex flex-col justify-center"
                    >
                      <p className="text-xs font-medium tracking-wide text-[#F4CB4D] mb-3">
                        Handcrafted Artisanal Indian Sweets · Pan-India Delivery
                      </p>
                      <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.1] text-white text-balance">
                        AU Special Murmura Laddu
                      </h1>
                      <p className="mt-4 font-display text-xl sm:text-2xl text-[#F4CB4D] flex items-center gap-2">
                        <span>Chhota Sa Laddu, Badi Khushi</span>
                        <Heart className="w-5 h-5 fill-[#F4CB4D] text-[#F4CB4D] shrink-0" aria-hidden="true" />
                      </p>
                      <p className="mt-4 text-base text-[#E2ECE6] leading-relaxed max-w-xl">
                        Crisp golden puffed rice folded in pure organic sugarcane jaggery and
                        cardamom. Hand-rolled fresh in small batches so every bite stays crunchy from
                        our kitchen to your home.
                      </p>

                      <div className="mt-8 flex flex-wrap items-center gap-4">
                        <button
                          type="button"
                          onClick={() => handleNavigate('storefront', 'shop')}
                          className="inline-flex items-center gap-2 px-7 py-3.5 min-h-[48px] bg-[#EAB308] text-[#09261C] text-sm font-bold rounded-lg hover:bg-[#D99B16] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <span>Shop Now</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleNavigate('storefront', 'about')}
                          className="inline-flex items-center gap-2 px-6 py-3.5 min-h-[48px] border border-white/30 text-white text-sm font-semibold rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <span>Why AU Special</span>
                        </button>
                      </div>
                    </motion.div>

                    <motion.div
                      initial={{opacity: 0, scale: 0.98}}
                      animate={{opacity: 1, scale: 1}}
                      transition={{duration: 0.5}}
                      className="lg:col-span-6"
                    >
                      <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#09261C] aspect-[16/10] lg:aspect-auto lg:h-full shadow-2xl">
                        <img
                          src={BRAND_IMAGES.hero}
                          alt="Golden crispy AU Special Murmura Laddus served in an antique brass bowl"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-5 sm:p-6">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/95">
                            <span className="font-semibold">Bade (12 pcs) & Chhote (30 pcs)</span>
                            <span className="text-[#F4CB4D] font-medium">
                              100% Pure Organic Jaggery
                            </span>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  </div>
                </div>

                {/* 4-Column Craft Strip below Hero Split */}
                <div className="border-t border-white/10 bg-[#09261C]">
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 grid grid-cols-2 lg:grid-cols-4 gap-6 text-xs sm:text-sm">
                    <div className="flex items-center gap-3 text-[#E2ECE6]">
                      <Flame className="w-5 h-5 text-[#F4CB4D] shrink-0" />
                      <span>Slow-Roasted Crisp Murmura</span>
                    </div>
                    <div className="flex items-center gap-3 text-[#E2ECE6]">
                      <ShieldCheck className="w-5 h-5 text-[#F4CB4D] shrink-0" />
                      <span>Zero Refined Sugar or Chemicals</span>
                    </div>
                    <div className="flex items-center gap-3 text-[#E2ECE6]">
                      <PackageCheck className="w-5 h-5 text-[#F4CB4D] shrink-0" />
                      <span>Moisture-Lock Freshness Seal</span>
                    </div>
                    <div className="flex items-center gap-3 text-[#E2ECE6]">
                      <Truck className="w-5 h-5 text-[#F4CB4D] shrink-0" />
                      <span>Pan-India Express & COD</span>
                    </div>
                  </div>
                </div>
              </section>

              {/* BEST SELLING PRODUCTS SECTION */}
              <section id="shop" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#EAE1C8]">
                  <div>
                    <p className="text-xs font-semibold text-[#9A6B06] mb-1.5">
                      Freshly Packed Signature Collection
                    </p>
                    <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#0F3D2E] text-balance">
                      Best Selling Murmura Laddus
                    </h2>
                  </div>

                  {/* Search & Category Controls */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#546A5E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search laddus..."
                        aria-label="Search products"
                        className="pl-10 pr-4 py-2.5 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] w-full sm:w-64 focus:outline-none focus:border-[#0F3D2E]"
                      />
                    </div>
                    {categories.length > 1 && (
                      <div className="flex items-center gap-1 p-1 bg-[#F5F0E1] rounded-lg overflow-x-auto">
                        {categories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setCategoryFilter(cat)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                              categoryFilter === cat
                                ? 'bg-white text-[#0F3D2E] shadow-xs'
                                : 'text-[#4A5D52] hover:text-[#0F3D2E]'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {filteredProducts.length === 0 ? (
                  <div className="mt-10 bg-white border border-[#EAE1C8] rounded-xl p-10 text-center">
                    <p className="text-sm text-[#4A5D52]">
                      No products matched "{searchQuery}". Clear your search to see all laddus.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setCategoryFilter('All');
                      }}
                      className="mt-4 px-4 py-2 bg-[#0F3D2E] text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Show All Products
                    </button>
                  </div>
                ) : (
                  <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                    {filteredProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        onAddToCart={(p) => addToCart(p, 1)}
                        onBuyNow={(p) => handleBuyNow(p, 1)}
                        onInspect={openProductDetail}
                      />
                    ))}
                  </div>
                )}
              </section>

              {/* WHY CHOOSE AU SPECIAL + ABOUT US SECTION */}
              <section id="about" className="bg-[#F5F0E1] border-y border-[#EAE1C8] py-16 sm:py-20">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
                    <div className="lg:col-span-5">
                      <div className="rounded-2xl overflow-hidden border border-[#D8CEB4] bg-white aspect-[4/3] shadow-sm">
                        <img
                          src={BRAND_IMAGES.aboutCraft}
                          alt="Artisanal preparation of roasted murmura and melted organic jaggery in a brass kadhai"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>

                    <div className="lg:col-span-7 space-y-6">
                      <div>
                        <p className="text-xs font-semibold text-[#9A6B06] mb-1.5">
                          About Us & Why Choose AU Special
                        </p>
                        <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#0F3D2E] text-balance">
                          Traditional Craft, Unmatched Crunch in Every Bite
                        </h2>
                        <p className="mt-3 text-base text-[#354B40] leading-relaxed">
                          Born from a family mithai tradition, AU Special Murmura Laddu focuses on
                          doing one timeless Indian sweet to perfection. Instead of mass-produced
                          glucose syrup, we slowly caramelize sun-ripened sugarcane jaggery in heavy
                          brass kadais and hand-roll every batch while warm.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                        <div className="bg-white border border-[#EAE1C8] rounded-xl p-5">
                          <div className="flex items-center gap-2.5 text-[#0F3D2E] font-semibold text-sm mb-1.5">
                            <Award className="w-4 h-4 text-[#D99B16]" />
                            <span>Pure Organic Jaggery</span>
                          </div>
                          <p className="text-xs text-[#4A5D52] leading-relaxed">
                            Mineral-rich unrefined gur only — zero white sugar, liquid glucose, or
                            artificial glazing agents.
                          </p>
                        </div>
                        <div className="bg-white border border-[#EAE1C8] rounded-xl p-5">
                          <div className="flex items-center gap-2.5 text-[#0F3D2E] font-semibold text-sm mb-1.5">
                            <Sparkles className="w-4 h-4 text-[#D99B16]" />
                            <span>Hygienic Small Batches</span>
                          </div>
                          <p className="text-xs text-[#4A5D52] leading-relaxed">
                            Triple-sieved crisp puffed rice roasted fresh daily in spotless
                            food-grade kitchens.
                          </p>
                        </div>
                        <div className="bg-white border border-[#EAE1C8] rounded-xl p-5">
                          <div className="flex items-center gap-2.5 text-[#0F3D2E] font-semibold text-sm mb-1.5">
                            <PackageCheck className="w-4 h-4 text-[#D99B16]" />
                            <span>Zero-Soggy Packaging</span>
                          </div>
                          <p className="text-xs text-[#4A5D52] leading-relaxed">
                            Multi-layer barrier pouches lock out humidity so laddus stay crunchy for
                            up to 45 days.
                          </p>
                        </div>
                        <div className="bg-white border border-[#EAE1C8] rounded-xl p-5">
                          <div className="flex items-center gap-2.5 text-[#0F3D2E] font-semibold text-sm mb-1.5">
                            <Truck className="w-4 h-4 text-[#D99B16]" />
                            <span>All-India Safe Dispatch</span>
                          </div>
                          <p className="text-xs text-[#4A5D52] leading-relaxed">
                            Cushioned boxes delivered reliably across 19,000+ Indian PIN codes via
                            UPI, Cards & COD.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* CUSTOMER REVIEWS SECTION */}
              <section id="reviews" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
                <div className="flex flex-wrap items-end justify-between gap-4 pb-8 border-b border-[#EAE1C8]">
                  <div>
                    <p className="text-xs font-semibold text-[#9A6B06] mb-1.5">
                      4.9 / 5 Average Rating Across India
                    </p>
                    <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#0F3D2E]">
                      Loved by Families Everywhere
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowReviewForm((prev) => !prev)}
                    className="px-4 py-2.5 border border-[#0F3D2E] text-[#0F3D2E] text-xs font-semibold rounded-lg hover:bg-[#F5F0E1] transition-colors cursor-pointer"
                  >
                    {showReviewForm ? 'Close Review Form' : 'Write a Review'}
                  </button>
                </div>

                {showReviewForm && (
                  <form
                    onSubmit={handleReviewSubmit}
                    className="mt-6 bg-white border border-[#EAE1C8] rounded-xl p-6 max-w-2xl space-y-4"
                  >
                    <h3 className="font-display text-lg font-semibold text-[#0F3D2E]">
                      Share Your Experience
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <input
                        type="text"
                        required
                        value={reviewForm.authorName}
                        onChange={(e) => setReviewForm({...reviewForm, authorName: e.target.value})}
                        placeholder="Your Full Name"
                        className="px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm"
                      />
                      <input
                        type="text"
                        required
                        value={reviewForm.city}
                        onChange={(e) => setReviewForm({...reviewForm, city: e.target.value})}
                        placeholder="City, State (e.g. Surat, Gujarat)"
                        className="px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm"
                      />
                      <select
                        value={reviewForm.productName}
                        onChange={(e) => setReviewForm({...reviewForm, productName: e.target.value})}
                        className="px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm"
                      >
                        <option value="AU Special Bade Murmura Laddu (12 Pieces)">
                          AU Special Bade Murmura Laddu (12 Pieces)
                        </option>
                        <option value="AU Special Chhote Murmura Laddu (30 Pieces)">
                          AU Special Chhote Murmura Laddu (30 Pieces)
                        </option>
                      </select>
                      <select
                        value={reviewForm.rating}
                        onChange={(e) =>
                          setReviewForm({...reviewForm, rating: Number(e.target.value)})
                        }
                        className="px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm"
                      >
                        <option value={5}>5 Stars — Exceptional</option>
                        <option value={4}>4 Stars — Very Good</option>
                        <option value={3}>3 Stars — Good</option>
                      </select>
                    </div>
                    <textarea
                      required
                      rows={3}
                      value={reviewForm.comment}
                      onChange={(e) => setReviewForm({...reviewForm, comment: e.target.value})}
                      placeholder="How was the crispness, jaggery taste, and delivery?"
                      className="w-full px-3.5 py-2 border border-[#D8CEB4] rounded-lg text-sm"
                    />
                    <button
                      type="submit"
                      disabled={submittingReview}
                      className="px-5 py-2.5 bg-[#0F3D2E] text-white text-xs font-semibold rounded-lg hover:bg-[#16513D] cursor-pointer"
                    >
                      {user
                        ? submittingReview
                          ? 'Publishing...'
                          : 'Publish Review'
                        : 'Sign in with Google & Publish'}
                    </button>
                  </form>
                )}

                <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
                  {reviews.slice(0, 6).map((rev) => (
                    <article
                      key={rev.id}
                      className="bg-white border border-[#EAE1C8] rounded-xl p-6 flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center gap-1 text-[#D99B16] mb-3">
                          {Array.from({length: rev.rating}).map((_, idx) => (
                            <Star key={idx} className="w-4 h-4 fill-[#D99B16]" aria-hidden="true" />
                          ))}
                        </div>
                        <p className="text-sm text-[#354B40] leading-relaxed">"{rev.comment}"</p>
                      </div>

                      <div className="pt-4 border-t border-[#F0EAE0] flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-semibold text-[#0F3D2E]">{rev.authorName}</div>
                          <div className="text-[#546A5E]">{rev.city}</div>
                        </div>
                        <span className="text-[#9A6B06] font-medium text-right">
                          {rev.productName}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              {/* CONTACT US & CUSTOMER SUPPORT SECTION */}
              <section
                id="contact"
                className="bg-[#0F3D2E] text-white py-14 sm:py-16 border-t border-[#09261C]"
              >
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                  <div className="lg:col-span-7 space-y-3">
                    <p className="text-xs font-semibold text-[#F4CB4D]">
                      Direct Customer Care & Bulk Festive Orders
                    </p>
                    <h2 className="font-display text-3xl font-semibold text-white">
                      Contact Us for Orders & Bulk Festive Packs
                    </h2>
                    <p className="text-sm text-[#E2ECE6] max-w-2xl leading-relaxed">
                      Ordering for Makar Sankranti, Lohri, Diwali gifting, weddings, or temple
                      prasad? Reach our kitchen dispatch team directly by phone or email for bulk
                      quotes and order support.
                    </p>

                    <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-[#E2ECE6]">
                      <div className="flex items-start gap-2.5">
                        <Phone className="w-4 h-4 text-[#F4CB4D] shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold text-white">Phone Support</div>
                          <div className="tabular-nums mt-0.5">{settings.storePhone}</div>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <Mail className="w-4 h-4 text-[#F4CB4D] shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold text-white">Email Support</div>
                          <div className="mt-0.5">{settings.storeEmail}</div>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <MapPin className="w-4 h-4 text-[#F4CB4D] shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold text-white">Craft Kitchen</div>
                          <div className="mt-0.5">{settings.storeAddress}</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col gap-3 lg:items-end">
                    <a
                      href={`mailto:${settings.storeEmail}`}
                      className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 min-h-[48px] bg-[#EAB308] text-[#09261C] text-sm font-bold rounded-lg hover:bg-[#D99B16] transition-colors whitespace-nowrap"
                    >
                      <Mail className="w-4 h-4" />
                      <span>Email Customer Support</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => handleNavigate('orders')}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] border border-white/30 text-white text-sm font-semibold rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <span>Track Your Order History</span>
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}
        </main>

        {/* FOOTER */}
        <footer className="bg-[#09261C] text-[#D8E5DE] border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="md:col-span-1 space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src={BRAND_IMAGES.logo}
                  alt="AU Special Murmura Laddu"
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover border border-[#D99B16]"
                />
                <div className="font-display text-base font-semibold text-white">
                  AU Special Murmura Laddu
                </div>
              </div>
              <p className="text-xs text-[#F4CB4D] font-medium">Chhota Sa Laddu, Badi Khushi ❤️</p>
              <p className="text-xs text-[#B8CBC1] leading-relaxed">
                Handcrafted Indian murmura laddus made with organic jaggery and delivered fresh
                across India.
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-white uppercase tracking-wider mb-3">
                Quick Links
              </h3>
              <ul className="space-y-2 text-xs">
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigate('storefront', 'shop')}
                    className="hover:text-[#F4CB4D] cursor-pointer"
                  >
                    Shop Laddus
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigate('storefront', 'about')}
                    className="hover:text-[#F4CB4D] cursor-pointer"
                  >
                    About AU Special
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigate('orders')}
                    className="hover:text-[#F4CB4D] cursor-pointer"
                  >
                    Customer Login & Orders
                  </button>
                </li>
                {(!user || isAdmin) && (
                  <li>
                    <button
                      type="button"
                      onClick={() => handleNavigate('admin')}
                      className="hover:text-[#F4CB4D] cursor-pointer"
                    >
                      Admin Login
                    </button>
                  </li>
                )}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-white uppercase tracking-wider mb-3">
                Store Policies
              </h3>
              <ul className="space-y-2 text-xs">
                <li>
                  <button
                    type="button"
                    onClick={() => setActivePolicy('privacy')}
                    className="hover:text-[#F4CB4D] cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActivePolicy('terms')}
                    className="hover:text-[#F4CB4D] cursor-pointer"
                  >
                    Terms & Conditions
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActivePolicy('shipping')}
                    className="hover:text-[#F4CB4D] cursor-pointer"
                  >
                    Shipping Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActivePolicy('refund')}
                    className="hover:text-[#F4CB4D] cursor-pointer"
                  >
                    Return & Refund Policy
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-white uppercase tracking-wider mb-3">
                Connect With Us
              </h3>
              <div className="flex items-center gap-3">
                <a
                  href="https://instagram.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center hover:bg-[#EAB308] hover:text-[#09261C] transition-colors"
                >
                  <Instagram className="w-4 h-4" />
                </a>
                <a
                  href="https://facebook.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook"
                  className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center hover:bg-[#EAB308] hover:text-[#09261C] transition-colors"
                >
                  <Facebook className="w-4 h-4" />
                </a>
                <a
                  href="https://youtube.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="YouTube"
                  className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center hover:bg-[#EAB308] hover:text-[#09261C] transition-colors"
                >
                  <Youtube className="w-4 h-4" />
                </a>
              </div>
              <p className="mt-4 text-xs text-[#B8CBC1]">
                UPI, Google Pay, PhonePe, Paytm, Cards & COD supported across India.
              </p>
            </div>
          </div>

          <div className="border-t border-white/10 py-4 px-4 text-center text-xs text-[#9BB0A5]">
            © {new Date().getFullYear()} AU Special Murmura Laddu. All rights reserved.
          </div>
        </footer>

        {/* Modals & Drawers */}
        <ProductModal
          product={inspectProduct}
          onClose={closeProductDetail}
          onAddToCart={addToCart}
          onBuyNow={handleBuyNow}
        />

        <CartDrawer
          open={cartOpen}
          items={cart}
          settings={settings}
          onClose={() => setCartOpen(false)}
          onUpdateQty={updateCartQty}
          onRemoveItem={removeCartItem}
          onCheckout={() => {
            setCartOpen(false);
            setCheckoutOpen(true);
          }}
        />

        <CheckoutModal
          open={checkoutOpen}
          user={user}
          items={cart}
          settings={settings}
          onClose={() => setCheckoutOpen(false)}
          onOrderSuccess={() => {
            setCart([]);
          }}
          onViewOrderHistory={() => handleNavigate('orders')}
        />

        <PolicyModal policyKey={activePolicy} onClose={() => setActivePolicy(null)} />

        {/* Subtle Toast Feedback */}
        {toast && (
          <div
            role="status"
            className="fixed bottom-5 right-5 z-50 bg-[#0F3D2E] text-white px-4 py-3 rounded-xl shadow-lg border border-[#D99B16]/40 flex items-center gap-2 text-sm font-medium"
          >
            <Check className="w-4 h-4 text-[#F4CB4D]" />
            <span>{toast}</span>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
