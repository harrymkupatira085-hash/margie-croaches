import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminPanel from './components/AdminPanel.jsx';
import CartDrawer from './components/CartDrawer.jsx';
import CheckoutModal from './components/CheckoutModal.jsx';
import ProductModal from './components/ProductModal.jsx';
import TrackOrderModal from './components/TrackOrderModal.jsx';
import {
  IconBag,
  IconCheck,
  IconChevronDown,
  IconClose,
  IconCopy,
  IconHeart,
  IconMenu,
  IconPhone,
  IconSearch,
  IconSparkle,
  IconWhatsApp,
} from './components/Icons.jsx';
import { CATEGORIES, PRODUCTS as SEED_PRODUCTS } from './data/products.js';
import { STORE as BASE_STORE } from './data/store.js';
import {
  apiRequest,
  getBackendMode,
  mergeStoreSettings,
  normalizeProductAssets,
} from './utils/api.js';
import {
  fetchFirebaseProducts,
  fetchFirebaseSettings,
} from './utils/firebaseApi.js';
import {
  buildGeneralWhatsAppUrl,
  formatPrice,
  getCartSummary,
} from './utils/format.js';

const CART_STORAGE_KEY = 'margie_crochets_cart_v1';

function loadSavedCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getRouteFromHash() {
  return window.location.hash.toLowerCase().startsWith('#admin') ? 'admin' : 'store';
}

export default function App() {
  const [route, setRoute] = useState(getRouteFromHash);
  const [store, setStore] = useState(BASE_STORE);
  const [products, setProducts] = useState(SEED_PRODUCTS);
  const [cart, setCart] = useState(loadSavedCart);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('featured');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [trackOpen, setTrackOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);
  const [toast, setToast] = useState('');
  const [copiedPhoneId, setCopiedPhoneId] = useState('');

  useEffect(() => {
    function handleHashChange() {
      setRoute(getRouteFromHash());
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const loadLiveStorefront = useCallback(async () => {
    const mode = getBackendMode();
    if (mode === 'static') return;
    try {
      const [productsRes, settingsRes] =
        mode === 'firebase'
          ? await Promise.all([fetchFirebaseProducts(), fetchFirebaseSettings()])
          : await Promise.all([apiRequest('products'), apiRequest('settings')]);
      if (Array.isArray(productsRes.products) && productsRes.products.length > 0) {
        setProducts(productsRes.products.map(normalizeProductAssets));
      }
      if (settingsRes.settings) {
        setStore(mergeStoreSettings(BASE_STORE, settingsRes.settings));
      }
    } catch {
      // Keep local seed catalog when the backend isn't reachable yet
    }
  }, []);

  useEffect(() => {
    loadLiveStorefront();
  }, [loadLiveStorefront]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  const notify = useCallback((message) => setToast(message), []);

  function navigateTo(nextRoute) {
    if (nextRoute === 'admin') {
      window.location.hash = '#admin';
    } else {
      window.location.hash = '';
      if (window.location.href.endsWith('#')) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
    setRoute(nextRoute);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const { totalCount } = useMemo(() => getCartSummary(cart), [cart]);

  const availableCategories = useMemo(() => {
    const extras = products
      .map((p) => p.category)
      .filter((c) => c && !CATEGORIES.includes(c));
    return [...CATEGORIES, ...Array.from(new Set(extras))];
  }, [products]);

  const categoryCounts = useMemo(() => {
    const counts = { All: products.length };
    for (const p of products) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    return counts;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = products.filter((product) => {
      const matchesCategory = category === 'All' || product.category === category;
      const matchesQuery =
        !q ||
        product.name.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q) ||
        (product.description || '').toLowerCase().includes(q) ||
        (product.colorOptions || []).some((c) => c.toLowerCase().includes(q));
      return matchesCategory && matchesQuery;
    });

    if (sortBy === 'name') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'price-low') {
      list = [...list].sort((a, b) => {
        const pa = typeof a.price === 'number' ? a.price : Number.POSITIVE_INFINITY;
        const pb = typeof b.price === 'number' ? b.price : Number.POSITIVE_INFINITY;
        return pa - pb;
      });
    } else if (sortBy === 'available') {
      list = [...list].sort((a, b) => Number(b.available) - Number(a.available));
    }
    return list;
  }, [products, category, search, sortBy]);

  function addToCart(product, options = {}) {
    const quantity = Math.max(1, Number(options.quantity) || 1);
    const color = options.color ?? product.colorOptions?.[0] ?? '';
    const note = (options.note || '').trim();
    const key = `${product.id}__${color}__${note}`;

    setCart((prev) => {
      const existing = prev.find((item) => item.key === key);
      if (existing) {
        return prev.map((item) =>
          item.key === key
            ? { ...item, quantity: Math.min(20, item.quantity + quantity) }
            : item
        );
      }
      return [
        ...prev,
        {
          key,
          id: product.id,
          name: product.name,
          image: product.image,
          price: product.price,
          quantity,
          color,
          note,
        },
      ];
    });
    notify(`Added ${product.name} to your bag`);
  }

  function updateQty(key, nextQty) {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((item) => item.key !== key));
      return;
    }
    setCart((prev) =>
      prev.map((item) =>
        item.key === key ? { ...item, quantity: Math.min(20, nextQty) } : item
      )
    );
  }

  function removeItem(key) {
    setCart((prev) => prev.filter((item) => item.key !== key));
  }

  function clearCart() {
    setCart([]);
  }

  async function copyPaymentNumber(number, label, id) {
    try {
      await navigator.clipboard.writeText(number);
      setCopiedPhoneId(id);
      notify(`${label} number copied`);
      setTimeout(() => setCopiedPhoneId(''), 2000);
    } catch {
      notify(`${label}: ${number}`);
    }
  }

  if (route === 'admin') {
    return (
      <>
        <AdminPanel
          store={store}
          onBackToStore={() => navigateTo('store')}
          onStoreChanged={loadLiveStorefront}
          onNotify={notify}
        />
        {toast && (
          <div className="toast" role="status" aria-live="polite">
            <IconCheck size={16} />
            <span>{toast}</span>
          </div>
        )}
      </>
    );
  }

  const navLinks = [
    { href: '#shop', label: 'Shop' },
    { href: '#how-to-order', label: 'How to Order' },
    { href: '#about', label: 'About' },
    { href: '#faq', label: 'FAQ' },
  ];

  return (
    <div className="page-shell">
      <div className="announcement-bar">
        <div className="container">
          <p>{store.announcement}</p>
        </div>
      </div>

      <header className="site-header">
        <div className="container header-inner">
          <a href="#top" className="brand-link" onClick={() => setMobileMenuOpen(false)}>
            <img src={store.logo} alt={store.name} className="brand-avatar" />
            <span className="brand-text">
              <strong>{store.name}</strong>
              <small>{store.tagline}</small>
            </span>
          </a>

          <nav className="desktop-nav" aria-label="Main navigation">
            {navLinks.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
            <button
              type="button"
              className="nav-text-btn"
              onClick={() => setTrackOpen(true)}
            >
              Track Order
            </button>
          </nav>

          <div className="header-actions">
            <a
              href={buildGeneralWhatsAppUrl(undefined, store)}
              target="_blank"
              rel="noreferrer"
              className="btn-icon-label hide-mobile"
              aria-label="Chat on WhatsApp"
            >
              <IconWhatsApp size={18} />
              <span>WhatsApp</span>
            </a>

            <button
              type="button"
              className="cart-trigger"
              onClick={() => setCartOpen(true)}
              aria-label={`Open shopping bag, ${totalCount} items`}
            >
              <IconBag size={20} />
              <span className="hide-xs">Bag</span>
              {totalCount > 0 && <span className="cart-badge">{totalCount}</span>}
            </button>

            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <IconClose size={22} /> : <IconMenu size={22} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="mobile-nav" aria-label="Mobile navigation">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              className="mobile-nav-btn"
              onClick={() => {
                setMobileMenuOpen(false);
                setTrackOpen(true);
              }}
            >
              Track Order
            </button>
            <button
              type="button"
              className="mobile-nav-btn"
              onClick={() => navigateTo('admin')}
            >
              Admin Dashboard
            </button>
            <a
              href={buildGeneralWhatsAppUrl(undefined, store)}
              target="_blank"
              rel="noreferrer"
              className="mobile-wa-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              <IconWhatsApp size={18} />
              Chat on WhatsApp ({store.displayPhone})
            </a>
          </nav>
        )}
      </header>

      <main id="top">
        <section className="hero">
          <div className="container hero-grid">
            <div className="hero-copy">
              <p className="hero-script">
                <IconSparkle size={14} /> {store.tagline}
              </p>
              <h1>Soft, Stylish Crochet Made Just For You.</h1>
              <p className="hero-subtitle">
                Handmade beanies, ruffle cat-ear hats, bucket hats, custom mini
                skirts, scrunchies, and statement bags—crafted to order in your
                favourite colours and sizes.
              </p>

              <div className="hero-ctas">
                <a href="#shop" className="btn btn-primary btn-lg">
                  Browse Collection
                </a>
                <a
                  href={buildGeneralWhatsAppUrl(
                    `Hi ${store.name}! I would love to request a custom crochet order.`,
                    store
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary btn-lg"
                >
                  <IconWhatsApp size={18} />
                  Custom Order
                </a>
              </div>

              <ul className="trust-pills">
                <li>
                  <IconHeart size={14} /> Handmade in {store.location}
                </li>
                <li>
                  <IconCheck size={14} /> Custom colours &amp; sizes
                </li>
                <li>
                  <IconCheck size={14} /> Airtel Money &amp; Mpamba
                </li>
              </ul>
            </div>

            <div className="hero-visual">
              <div className="hero-card hero-card-main">
                <img
                  src={store.heroImages[0].src}
                  alt={store.heroImages[0].alt}
                  loading="eager"
                  decoding="async"
                />
              </div>
              <div className="hero-card hero-card-top">
                <img
                  src={store.heroImages[1].src}
                  alt={store.heroImages[1].alt}
                  loading="eager"
                  decoding="async"
                />
              </div>
              <div className="hero-card hero-card-bottom">
                <img
                  src={store.heroImages[2].src}
                  alt={store.heroImages[2].alt}
                  loading="eager"
                  decoding="async"
                />
              </div>
              <div className="hero-float-badge">
                <img src={store.logo} alt="" />
                <div>
                  <strong>{products.length} Designs</strong>
                  <span>Order online &amp; track</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how-to-order" className="steps-section">
          <div className="container">
            <div className="steps-grid">
              {store.steps.map((step) => (
                <div key={step.number} className="step-card">
                  <span className="step-number">{step.number}</span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="shop" className="shop-section">
          <div className="container">
            <div className="section-heading">
              <span className="eyebrow-tag">Our Collection</span>
              <h2>Shop Handmade Pieces</h2>
              <p>
                Tap any piece to choose colours, add custom notes, or place your
                order with instant order tracking.
              </p>
            </div>

            <div className="shop-controls">
              <div className="category-pills" role="tablist" aria-label="Filter by category">
                {availableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={category === cat}
                    className={`pill-btn ${category === cat ? 'pill-active' : ''}`}
                    onClick={() => setCategory(cat)}
                  >
                    {cat} <span>{categoryCounts[cat] || 0}</span>
                  </button>
                ))}
              </div>

              <div className="search-sort-row">
                <div className="search-box">
                  <IconSearch size={17} />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search beanies, hats, skirts, colours..."
                    aria-label="Search products"
                  />
                  {search && (
                    <button
                      type="button"
                      className="clear-search"
                      aria-label="Clear search"
                      onClick={() => setSearch('')}
                    >
                      <IconClose size={14} />
                    </button>
                  )}
                </div>

                <label className="sort-select">
                  <span className="sr-only">Sort products</span>
                  <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                    <option value="featured">Sort: Featured</option>
                    <option value="name">Sort: Name (A–Z)</option>
                    <option value="price-low">Sort: Price (Low–High)</option>
                    <option value="available">Sort: In Stock First</option>
                  </select>
                </label>
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="empty-state card-surface">
                <h3>No matching items found</h3>
                <p>Try another keyword or clear your filters to browse everything.</p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setCategory('All');
                    setSearch('');
                  }}
                >
                  Show All Designs
                </button>
              </div>
            ) : (
              <div className="product-grid">
                {filteredProducts.map((product) => (
                  <article key={product.id} className="product-card">
                    <div
                      className="product-media"
                      onClick={() => setSelectedProduct(product)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedProduct(product);
                        }
                      }}
                    >
                      <img
                        src={product.image}
                        alt={product.name}
                        loading="lazy"
                        decoding="async"
                      />
                      {product.badge && (
                        <span className="card-badge">{product.badge}</span>
                      )}
                      {!product.available && (
                        <span className="card-soldout">Sold out</span>
                      )}
                      <span className="quick-view-pill">Quick view</span>
                    </div>

                    <div className="product-body">
                      <div className="product-meta">
                        <span>{product.category}</span>
                        <span
                          className={`stock-dot ${
                            product.available ? 'stock-in' : 'stock-out'
                          }`}
                        >
                          {product.available ? 'Made to order' : 'Sold out'}
                        </span>
                      </div>

                      <h3>
                        <button
                          type="button"
                          className="product-title-btn"
                          onClick={() => setSelectedProduct(product)}
                        >
                          {product.name}
                        </button>
                      </h3>

                      <p className="product-desc">{product.description}</p>

                      <div className="product-footer">
                        <span className="product-price">
                          {formatPrice(product.price, store.currency)}
                        </span>
                        {product.available ? (
                          <div className="product-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setSelectedProduct(product)}
                            >
                              Options
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => addToCart(product)}
                            >
                              + Add
                            </button>
                          </div>
                        ) : (
                          <span className="soldout-label">Unavailable</span>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}

            <div className="custom-banner">
              <div>
                <span className="eyebrow-tag">Have a photo in mind?</span>
                <h3>We also take custom crochet requests!</h3>
                <p>
                  Send us a screenshot or tell us the colours, style, and size you
                  want—Margie will bring it to life stitch by stitch.
                </p>
              </div>
              <a
                href={buildGeneralWhatsAppUrl(
                  `Hi ${store.name}! I have a custom design idea I would love to share.`,
                  store
                )}
                target="_blank"
                rel="noreferrer"
                className="btn btn-whatsapp btn-lg"
              >
                <IconWhatsApp size={20} />
                Send Design on WhatsApp
              </a>
            </div>
          </div>
        </section>

        <section id="about" className="about-section">
          <div className="container about-grid">
            <div className="about-logo-card">
              <img src={store.logo} alt={store.name} />
            </div>

            <div className="about-copy">
              <span className="eyebrow-tag">About the Brand</span>
              <h2>Handmade with Love, Stitch by Stitch.</h2>
              <p>
                <strong>{store.name}</strong> creates cozy, expressive handmade
                crochet pieces—from viral cat-ear ruffle hats and safety-pin
                beanies to custom-fitted skirts, scrunchies, and shoulder bags.
              </p>
              <p>
                Every item is made to order in {store.location}, so you can choose
                your favourite colour combinations, match your outfit, or order a
                thoughtful handmade gift.
              </p>

              <div className="payment-strip">
                {store.payments.map((method) => (
                  <div key={method.id} className="payment-info-card">
                    <div>
                      <small>{method.label}</small>
                      <strong>{method.number}</strong>
                    </div>
                    <button
                      type="button"
                      className="copy-pill"
                      onClick={() =>
                        copyPaymentNumber(method.number, method.label, method.id)
                      }
                    >
                      {copiedPhoneId === method.id ? (
                        <>
                          <IconCheck size={13} /> Copied
                        </>
                      ) : (
                        <>
                          <IconCopy size={13} /> Copy
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="faq" className="faq-section">
          <div className="container faq-container">
            <div className="section-heading">
              <span className="eyebrow-tag">Questions &amp; Answers</span>
              <h2>Frequently Asked Questions</h2>
            </div>

            <div className="faq-list">
              {store.faqs.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.question} className={`faq-item ${isOpen ? 'faq-open' : ''}`}>
                    <button
                      type="button"
                      className="faq-question"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    >
                      <span>{item.question}</span>
                      <IconChevronDown size={18} />
                    </button>
                    {isOpen && <p className="faq-answer">{item.answer}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <div className="brand-link">
              <img src={store.logo} alt={store.name} className="brand-avatar" />
              <span className="brand-text">
                <strong>{store.name}</strong>
                <small>{store.tagline}</small>
              </span>
            </div>
            <p>
              Cozy, handmade crochet wear &amp; accessories made to order in{' '}
              {store.location}.
            </p>
          </div>

          <div>
            <h4>Quick Links</h4>
            <ul className="footer-links">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => setTrackOpen(true)}
                >
                  Track Order
                </button>
              </li>
              <li>
                <a
                  href="#admin"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo('admin');
                  }}
                >
                  Admin Dashboard
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h4>Payments</h4>
            <ul className="footer-links">
              {store.payments.map((method) => (
                <li key={method.id}>
                  <span>
                    {method.label}: <strong>{method.number}</strong>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4>Contact &amp; Orders</h4>
            <div className="footer-contact">
              <a
                href={buildGeneralWhatsAppUrl(undefined, store)}
                target="_blank"
                rel="noreferrer"
                className="btn btn-whatsapp btn-sm"
              >
                <IconWhatsApp size={16} />
                WhatsApp Us
              </a>
              <a href={`tel:${store.displayPhone.replace(/\s+/g, '')}`} className="phone-link">
                <IconPhone size={15} /> {store.displayPhone}
              </a>
            </div>
          </div>
        </div>

        <div className="container footer-bottom">
          <p>
            © {new Date().getFullYear()} {store.name}. Handmade with love in {store.location}.
          </p>
        </div>
      </footer>

      <a
        href={buildGeneralWhatsAppUrl(undefined, store)}
        target="_blank"
        rel="noreferrer"
        className="floating-wa"
        aria-label={`Chat with ${store.name} on WhatsApp`}
      >
        <IconWhatsApp size={26} />
        <span>Order on WhatsApp</span>
      </a>

      <ProductModal
        product={selectedProduct}
        store={store}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={addToCart}
      />

      <CartDrawer
        isOpen={cartOpen}
        items={cart}
        currency={store.currency}
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateQty}
        onRemove={removeItem}
        onClear={clearCart}
        onCheckout={() => {
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        isOpen={checkoutOpen}
        items={cart}
        store={store}
        onClose={() => setCheckoutOpen(false)}
        onClearCart={clearCart}
        onNotify={notify}
      />

      <TrackOrderModal
        isOpen={trackOpen}
        onClose={() => setTrackOpen(false)}
        store={store}
        currency={store.currency}
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <IconCheck size={16} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
