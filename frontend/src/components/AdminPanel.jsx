import { useCallback, useEffect, useMemo, useState } from 'react';
import { CATEGORIES, PRODUCTS as SEED_PRODUCTS } from '../data/products.js';
import {
  apiRequest,
  getBackendMode,
  isStaticOnlyHost,
  normalizeProductAssets,
  resolveAssetUrl,
  uploadProductImage,
} from '../utils/api.js';
import {
  checkFirebaseSession,
  changeFirebasePassword,
  createFirebaseProduct,
  computeFirebaseStats,
  deleteFirebaseOrder,
  deleteFirebaseProduct,
  fetchFirebaseOrders,
  fetchFirebaseProducts,
  fetchFirebaseSettings,
  loginFirebaseAdmin,
  logoutFirebaseAdmin,
  saveFirebaseSettings,
  seedFirebaseDefaults,
  setupFirebaseAdmin,
  updateFirebaseOrderStatus,
  updateFirebaseProduct,
} from '../utils/firebaseApi.js';
import { compressImageToDataUrl } from '../utils/image.js';
import { formatPrice } from '../utils/format.js';
import { isFirebaseConfigured } from '../utils/firebase.js';
import {
  IconCheck,
  IconClose,
  IconMapPin,
  IconSearch,
  IconTrash,
  IconWhatsApp,
} from './Icons.jsx';

const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'making',
  'completed',
  'unavailable',
  'cancelled',
];

const STATUS_LABELS = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  making: 'Making',
  completed: 'Completed',
  unavailable: 'Unavailable',
  cancelled: 'Cancelled',
};

const EMPTY_PRODUCT_FORM = {
  id: null,
  name: '',
  category: 'Beanies',
  price: '',
  available: true,
  image_url: '',
  badge: '',
  description: '',
  colorOptionsText: '',
  sort_order: 0,
};

export default function AdminPanel({
  store,
  onBackToStore,
  onStoreChanged,
  onNotify,
}) {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [authError, setAuthError] = useState('');
  const [backendOffline, setBackendOffline] = useState('');
  const [staticHostOnly, setStaticHostOnly] = useState(false);

  const [tab, setTab] = useState('orders');
  const [stats, setStats] = useState(null);
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [settingsForm, setSettingsForm] = useState({
    store_name: store.name,
    tagline: store.tagline,
    location: store.location,
    currency: store.currency,
    announcement: store.announcement,
    whatsapp_number: store.whatsappNumber,
    display_phone: store.displayPhone,
    airtel_number: store.payments[0]?.number || '',
    tnm_number: store.payments[1]?.number || '',
  });

  const [orderFilter, setOrderFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '' });
  const [pwMessage, setPwMessage] = useState('');
  const [pwError, setPwError] = useState('');

  const loadSession = useCallback(async () => {
    setAuthLoading(true);
    setBackendOffline('');
    const mode = getBackendMode();
    if (mode === 'firebase') {
      setStaticHostOnly(false);
      try {
        const data = await checkFirebaseSession();
        setUser(data.user);
        setHasAdmin(Boolean(data.has_admin));
      } catch (err) {
        setBackendOffline(err.message);
      } finally {
        setAuthLoading(false);
      }
      return;
    }
    if (isStaticOnlyHost()) {
      setStaticHostOnly(true);
      setAuthLoading(false);
      return;
    }
    setStaticHostOnly(false);
    try {
      const data = await apiRequest('session');
      setUser(data.user);
      setHasAdmin(Boolean(data.has_admin));
    } catch (err) {
      setBackendOffline(err.message);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    try {
      const mode = getBackendMode();
      let statsRes;
      let ordersRes;
      let productsRes;
      let settingsRes;
      if (mode === 'firebase') {
        [ordersRes, productsRes, settingsRes] = await Promise.all([
          fetchFirebaseOrders(store.name),
          fetchFirebaseProducts(),
          fetchFirebaseSettings(),
        ]);
        if (!productsRes.products.length) {
          await seedFirebaseDefaults(SEED_PRODUCTS, store);
          productsRes = await fetchFirebaseProducts();
          settingsRes = await fetchFirebaseSettings();
        }
        statsRes = { stats: computeFirebaseStats(productsRes.products || [], ordersRes.orders || []) };
      } else {
        [statsRes, ordersRes, productsRes, settingsRes] = await Promise.all([
          apiRequest('stats'),
          apiRequest('orders'),
          apiRequest('products'),
          apiRequest('settings'),
        ]);
      }
      setStats(statsRes.stats);
      setOrders(ordersRes.orders || []);
      setProducts((productsRes.products || []).map(normalizeProductAssets));
      if (settingsRes.settings) {
        setSettingsForm(settingsRes.settings);
      }
    } catch (err) {
      if (err.status === 401) {
        setUser(null);
      } else {
        onNotify(err.message);
      }
    }
  }, [onNotify, store]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (user) {
      loadDashboard();
    }
  }, [user, loadDashboard]);

  async function handleLogin(e) {
    e.preventDefault();
    setAuthError('');
    const form = Object.fromEntries(new FormData(e.target));
    try {
      const data = getBackendMode() === 'firebase'
        ? await loginFirebaseAdmin(form)
        : await apiRequest('login', {
            method: 'POST',
            body: JSON.stringify(form),
          });
      setUser(data.user);
      onNotify(`Welcome back, ${data.user.full_name}!`);
    } catch (err) {
      setAuthError(err.message);
    }
  }

  async function handleSetupAdmin(e) {
    e.preventDefault();
    setAuthError('');
    const form = Object.fromEntries(new FormData(e.target));
    try {
      const data = getBackendMode() === 'firebase'
        ? await setupFirebaseAdmin(form)
        : await apiRequest('setup_admin', {
            method: 'POST',
            body: JSON.stringify(form),
          });
      setHasAdmin(true);
      setUser(data.user);
      onNotify('Admin account created!');
    } catch (err) {
      setAuthError(err.message);
    }
  }

  async function handleLogout() {
    try {
      if (getBackendMode() === 'firebase') {
        await logoutFirebaseAdmin();
      } else {
        await apiRequest('logout', { method: 'POST', body: '{}' });
      }
    } catch {
      // ignore
    }
    setUser(null);
    onNotify('Logged out of Admin');
  }

  async function handleOrderStatus(orderId, status) {
    try {
      let data;
      if (getBackendMode() === 'firebase') {
        const order = orders.find((o) => o.id === orderId);
        data = await updateFirebaseOrderStatus(order, status, store.name);
      } else {
        data = await apiRequest(`order_status&id=${orderId}`, {
          method: 'POST',
          body: JSON.stringify({ status }),
        });
      }
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...data.order, whatsapp: data.whatsapp } : o
        )
      );
      if (getBackendMode() === 'firebase') {
        setStats(computeFirebaseStats(products, orders.map((o) => o.id === orderId ? data.order : o)));
      } else {
        const statsRes = await apiRequest('stats');
        setStats(statsRes.stats);
      }
      onNotify(`Order marked ${STATUS_LABELS[status]}`);
    } catch (err) {
      onNotify(err.message);
    }
  }

  async function handleDeleteOrder(order) {
    if (!window.confirm(`Delete order ${order.order_code} for ${order.customer_name}?`)) {
      return;
    }
    try {
      if (getBackendMode() === 'firebase') {
        await deleteFirebaseOrder(order);
      } else {
        await apiRequest(`orders&id=${order.id}`, { method: 'DELETE' });
      }
      setOrders((prev) => prev.filter((o) => o.id !== order.id));
      if (getBackendMode() === 'firebase') {
        setStats(computeFirebaseStats(products, orders.filter((o) => o.id !== order.id)));
      } else {
        const statsRes = await apiRequest('stats');
        setStats(statsRes.stats);
      }
      onNotify(`Deleted order ${order.order_code}`);
    } catch (err) {
      onNotify(err.message);
    }
  }

  function openNewProductModal() {
    setProductForm({
      ...EMPTY_PRODUCT_FORM,
      sort_order: products.length + 1,
    });
    setProductModalOpen(true);
  }

  function openEditProductModal(product) {
    setProductForm({
      id: product.id,
      name: product.name,
      category: product.category || 'Beanies',
      price: product.price === null ? '' : String(product.price),
      available: Boolean(product.available),
      image_url: product.image || product.image_url || '',
      badge: product.badge || '',
      description: product.description || '',
      colorOptionsText: (product.colorOptions || []).join(', '),
      sort_order: product.sort_order || 0,
    });
    setProductModalOpen(true);
  }

  async function handleImageUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      if (getBackendMode() === 'firebase') {
        const imageUrl = await compressImageToDataUrl(file);
        setProductForm((prev) => ({ ...prev, image_url: imageUrl }));
      } else {
        const res = await uploadProductImage(file);
        setProductForm((prev) => ({ ...prev, image_url: res.image_url }));
      }
      onNotify('Image uploaded!');
    } catch (err) {
      onNotify(err.message);
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    if (!productForm.name.trim()) {
      onNotify('Product name is required');
      return;
    }
    setSavingProduct(true);
    const payload = {
      name: productForm.name.trim(),
      category: productForm.category,
      price: productForm.price === '' ? null : Number(productForm.price),
      available: Boolean(productForm.available),
      image_url: productForm.image_url.trim(),
      badge: productForm.badge.trim(),
      description: productForm.description.trim(),
      colorOptions: productForm.colorOptionsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      sort_order: Number(productForm.sort_order) || 0,
    };
    try {
      if (productForm.id) {
        if (getBackendMode() === 'firebase') {
          await updateFirebaseProduct(productForm.id, payload);
        } else {
          await apiRequest(`products&id=${productForm.id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
        }
        onNotify('Product updated');
      } else {
        if (getBackendMode() === 'firebase') {
          await createFirebaseProduct(payload);
        } else {
          await apiRequest('products', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
        }
        onNotify('Product added');
      }
      setProductModalOpen(false);
      await loadDashboard();
      onStoreChanged();
    } catch (err) {
      onNotify(err.message);
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleToggleAvailability(product) {
    try {
      if (getBackendMode() === 'firebase') {
        await updateFirebaseProduct(product.id, { available: !product.available });
      } else {
        await apiRequest(`products&id=${product.id}`, {
          method: 'PUT',
          body: JSON.stringify({ available: !product.available }),
        });
      }
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? { ...p, available: !p.available } : p
        )
      );
      if (getBackendMode() === 'firebase') {
        setStats(computeFirebaseStats(
          products.map((p) => p.id === product.id ? { ...p, available: !p.available } : p),
          orders
        ));
      } else {
        const statsRes = await apiRequest('stats');
        setStats(statsRes.stats);
      }
      onStoreChanged();
      onNotify(
        `${product.name} marked ${!product.available ? 'in stock' : 'sold out'}`
      );
    } catch (err) {
      onNotify(err.message);
    }
  }

  async function handleDeleteProduct(product) {
    if (!window.confirm(`Delete "${product.name}" from the storefront?`)) {
      return;
    }
    try {
      if (getBackendMode() === 'firebase') {
        await deleteFirebaseProduct(product.id);
      } else {
        await apiRequest(`products&id=${product.id}`, { method: 'DELETE' });
      }
      setProducts((prev) => prev.filter((p) => p.id !== product.id));
      if (getBackendMode() === 'firebase') {
        setStats(computeFirebaseStats(products.filter((p) => p.id !== product.id), orders));
      } else {
        const statsRes = await apiRequest('stats');
        setStats(statsRes.stats);
      }
      onStoreChanged();
      onNotify(`Deleted ${product.name}`);
    } catch (err) {
      onNotify(err.message);
    }
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = getBackendMode() === 'firebase'
        ? await saveFirebaseSettings(settingsForm)
        : await apiRequest('settings', {
            method: 'PUT',
            body: JSON.stringify(settingsForm),
          });
      setSettingsForm(res.settings);
      onStoreChanged();
      onNotify('Store settings saved!');
    } catch (err) {
      onNotify(err.message);
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPwError('');
    setPwMessage('');
    try {
      if (getBackendMode() === 'firebase') {
        await changeFirebasePassword(pwForm);
      } else {
        await apiRequest('change_password', {
          method: 'POST',
          body: JSON.stringify(pwForm),
        });
      }
      setPwForm({ current_password: '', new_password: '' });
      setPwMessage('Password updated successfully.');
    } catch (err) {
      setPwError(err.message);
    }
  }

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((order) => {
      const matchStatus = orderFilter === 'all' || order.status === orderFilter;
      const matchQuery =
        !q ||
        order.order_code.toLowerCase().includes(q) ||
        order.customer_name.toLowerCase().includes(q) ||
        order.contact.toLowerCase().includes(q) ||
        order.delivery_location.toLowerCase().includes(q) ||
        order.items.some((i) => i.product_name.toLowerCase().includes(q));
      return matchStatus && matchQuery;
    });
  }, [orders, orderFilter, orderSearch]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const adminCategories = CATEGORIES.filter((c) => c !== 'All');

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="container admin-header-inner">
          <div className="brand-link">
            <img src={store.logo} alt={store.name} className="brand-avatar" />
            <span className="brand-text">
              <strong>{store.name} Admin</strong>
              <small>Manage orders, products &amp; settings</small>
            </span>
          </div>

          <div className="header-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onBackToStore}
            >
              ← View Storefront
            </button>
            {user && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleLogout}
              >
                Log out
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="container admin-main">
        {authLoading ? (
          <div className="admin-auth-card">
            <p className="muted-copy">Connecting to backend API...</p>
          </div>
        ) : staticHostOnly ? (
          <div className="admin-auth-card">
            <span className="eyebrow-tag">
              {isFirebaseConfigured() ? 'Static Hosting Mode' : 'Firebase Setup Required'}
            </span>
            <h2>{isFirebaseConfigured() ? 'Admin Needs a Live Backend' : 'Connect Firebase to Enable Admin'}</h2>
            <p className="muted-copy">
              {isFirebaseConfigured()
                ? 'This static site needs a live backend for the Admin dashboard.'
                : 'Firebase web configuration is missing, so Admin authentication and Firestore cannot start.'}
            </p>
            <div className="setup-checklist">
              <p><strong>How to use the Admin Dashboard:</strong></p>
              <ol>
                {isFirebaseConfigured() ? (
                  <>
                    <li>
                      <strong>Locally (XAMPP):</strong> Start Apache &amp; MySQL, import{' '}
                      <code>database.sql</code> (or run <code>migrate_full_stack.sql</code>),
                      and open <code>http://localhost/margie-crochets/#admin</code>.
                    </li>
                    <li>
                      <strong>Online:</strong> Host the <code>api/</code> folder and MySQL
                      database on a PHP server, set <code>MARGIE_ALLOWED_ORIGINS</code> there,
                      then add <code>VITE_API_URL</code> to your frontend hosting settings and
                      redeploy.
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      Open Firebase Console &rarr; <strong>Project settings</strong> &rarr;
                      {' '}<strong>Your apps</strong> &rarr; select your Web app.
                    </li>
                    <li>
                      Copy the <strong>firebaseConfig</strong> API key, auth domain, project ID,
                      storage bucket, messaging sender ID, and app ID.
                    </li>
                    <li>
                      Add them as <strong>VITE_FIREBASE_*</strong> GitHub Actions secrets, then
                      rerun the GitHub Pages deployment.
                    </li>
                  </>
                )}
              </ol>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={onBackToStore}
            >
              ← Back to Storefront
            </button>
          </div>
        ) : backendOffline ? (
          <div className="admin-auth-card">
            <span className="eyebrow-tag">Backend Offline</span>
            <h2>Start XAMPP to access Admin</h2>
            <p className="muted-copy">{backendOffline}</p>
            <div className="setup-checklist">
              <p><strong>Quick checklist:</strong></p>
              <ol>
                <li>Open <strong>XAMPP Control Panel</strong> and start <strong>Apache</strong> &amp; <strong>MySQL</strong>.</li>
                <li>Run <code>migrate_full_stack.sql</code> once in phpMyAdmin (or import <code>database.sql</code> for a fresh database).</li>
                <li>Click <strong>Retry Connection</strong> below.</li>
              </ol>
            </div>
            <button type="button" className="btn btn-primary btn-block" onClick={loadSession}>
              Retry Connection
            </button>
          </div>
        ) : !user ? (
          <div className="admin-auth-card">
            <span className="eyebrow-tag">
              {hasAdmin ? 'Secure Sign In' : 'First-Time Setup'}
            </span>
            <h2>{hasAdmin ? 'Admin Log In' : 'Create Your Admin Account'}</h2>
            <p className="muted-copy">
              {hasAdmin
                ? 'Sign in to manage customer orders, products, prices, and photos.'
                : 'No admin account exists yet. Create yours below (this setup form locks automatically afterwards).'}
            </p>

            {authError && (
              <p className="form-error" role="alert">
                {authError}
              </p>
            )}

            {hasAdmin ? (
              <form onSubmit={handleLogin}>
                <div className="field-group">
                  <label className="field-label" htmlFor="admin-email">
                    Email address
                  </label>
                  <input
                    id="admin-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="admin@example.com"
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="admin-password">
                    Password
                  </label>
                  <input
                    id="admin-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    required
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-block btn-lg">
                  Sign In to Dashboard
                </button>
              </form>
            ) : (
              <form onSubmit={handleSetupAdmin}>
                <div className="field-group">
                  <label className="field-label" htmlFor="setup-name">
                    Full name
                  </label>
                  <input
                    id="setup-name"
                    name="full_name"
                    type="text"
                    placeholder="Margie"
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="setup-phone">
                    Phone number
                  </label>
                  <input
                    id="setup-phone"
                    name="phone"
                    type="text"
                    defaultValue="0888864266"
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="setup-email">
                    Admin email
                  </label>
                  <input
                    id="setup-email"
                    name="email"
                    type="email"
                    placeholder="you@example.com"
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="setup-password">
                    Password (8+ characters)
                  </label>
                  <input
                    id="setup-password"
                    name="password"
                    type="password"
                    minLength={8}
                    placeholder="Choose a strong password"
                    required
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-block btn-lg">
                  Create Admin Account
                </button>
              </form>
            )}
          </div>
        ) : (
          <>
            {stats && (
              <section className="kpi-grid" aria-label="Store summary">
                <div className="kpi-card">
                  <span>Pending Orders</span>
                  <strong className={stats.orders_pending > 0 ? 'kpi-accent' : ''}>
                    {stats.orders_pending}
                  </strong>
                </div>
                <div className="kpi-card">
                  <span>Total Orders</span>
                  <strong>{stats.orders_total}</strong>
                </div>
                <div className="kpi-card">
                  <span>In Stock Items</span>
                  <strong>
                    {stats.products_in_stock} / {stats.products_total}
                  </strong>
                </div>
                <div className="kpi-card">
                  <span>Est. Revenue</span>
                  <strong>{formatPrice(stats.estimated_revenue || 0, settingsForm.currency || 'MK')}</strong>
                </div>
              </section>
            )}

            <div className="admin-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'orders'}
                className={`pill-btn ${tab === 'orders' ? 'pill-active' : ''}`}
                onClick={() => setTab('orders')}
              >
                Orders <span>{orders.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'products'}
                className={`pill-btn ${tab === 'products' ? 'pill-active' : ''}`}
                onClick={() => setTab('products')}
              >
                Products <span>{products.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'settings'}
                className={`pill-btn ${tab === 'settings' ? 'pill-active' : ''}`}
                onClick={() => setTab('settings')}
              >
                Settings &amp; Password
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm admin-refresh-btn"
                onClick={loadDashboard}
              >
                Refresh
              </button>
            </div>

            {tab === 'orders' && (
              <section>
                <div className="admin-toolbar">
                  <div className="category-pills" style={{ justifyContent: 'flex-start' }}>
                    {['all', ...ORDER_STATUSES].map((st) => (
                      <button
                        key={st}
                        type="button"
                        className={`pill-btn ${orderFilter === st ? 'pill-active' : ''}`}
                        onClick={() => setOrderFilter(st)}
                      >
                        {st === 'all' ? 'All' : STATUS_LABELS[st]}
                      </button>
                    ))}
                  </div>
                  <div className="search-box" style={{ maxWidth: 320 }}>
                    <IconSearch size={16} />
                    <input
                      type="search"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search code, name, phone..."
                    />
                  </div>
                </div>

                {filteredOrders.length === 0 ? (
                  <div className="empty-state card-surface">
                    <h3>No orders found</h3>
                    <p>Orders placed on the storefront will show up here automatically.</p>
                  </div>
                ) : (
                  <div className="admin-order-list">
                    {filteredOrders.map((order) => (
                      <article key={order.id} className="admin-order-card">
                        <div className="order-card-head">
                          <div>
                            <strong>{order.order_code}</strong> · {order.customer_name}
                            <div className="order-submeta">
                              <span>{order.contact}</span>
                              <span>·</span>
                              <span>
                                {order.payment_method === 'airtel'
                                  ? `Airtel Money (${settingsForm.airtel_number || '0888864266'})`
                                  : `TNM Mpamba (${settingsForm.tnm_number || '0998364366'})`}
                              </span>
                              <span>·</span>
                              <span>{new Date(order.created_at.replace(' ', 'T')).toLocaleString()}</span>
                            </div>
                          </div>
                          <span className={`status-pill status-${order.status}`}>
                            {STATUS_LABELS[order.status] || order.status}
                          </span>
                        </div>

                        <ul className="order-items-list">
                          {order.items.map((item) => (
                            <li key={item.id}>
                              <span>
                                <strong>{item.quantity} ×</strong> {item.product_name}
                                {item.color ? ` · ${item.color}` : ''}
                                {item.note ? ` (${item.note})` : ''}
                              </span>
                              <span>
                                {item.unit_price !== null
                                  ? formatPrice(
                                      item.unit_price * item.quantity,
                                      settingsForm.currency || 'MK'
                                    )
                                  : 'Ask for price'}
                              </span>
                            </li>
                          ))}
                        </ul>

                        <div className="order-location-row">
                          <IconMapPin size={15} />
                          <span>{order.delivery_location}</span>
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                              order.delivery_location
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-link-btn"
                          >
                            Map ↗
                          </a>
                        </div>

                        {order.order_notes && (
                          <p className="order-note-line">
                            <strong>Note:</strong> {order.order_notes}
                          </p>
                        )}

                        <div className="order-card-actions">
                          <div className="order-status-btns">
                            {ORDER_STATUSES.map((st) => (
                              <button
                                key={st}
                                type="button"
                                className={`mini-status-btn ${
                                  order.status === st ? 'mini-status-active' : ''
                                }`}
                                onClick={() => handleOrderStatus(order.id, st)}
                              >
                                {STATUS_LABELS[st]}
                              </button>
                            ))}
                          </div>
                          <div className="order-utility-btns">
                            {order.whatsapp && (
                              <a
                                href={order.whatsapp}
                                target="_blank"
                                rel="noreferrer"
                                className="btn btn-whatsapp btn-sm"
                              >
                                <IconWhatsApp size={15} />
                                WhatsApp
                              </a>
                            )}
                            <button
                              type="button"
                              className="icon-btn"
                              title="Delete order"
                              aria-label={`Delete order ${order.order_code}`}
                              onClick={() => handleDeleteOrder(order)}
                            >
                              <IconTrash size={15} />
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === 'products' && (
              <section>
                <div className="admin-toolbar">
                  <div className="search-box" style={{ maxWidth: 360 }}>
                    <IconSearch size={16} />
                    <input
                      type="search"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Search products..."
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={openNewProductModal}
                  >
                    + Add Product
                  </button>
                </div>

                <div className="admin-product-grid">
                  {filteredProducts.map((product) => (
                    <article key={product.id} className="admin-product-card">
                      <img src={product.image} alt={product.name} />
                      <div className="admin-product-body">
                        <div className="product-meta">
                          <span>{product.category}</span>
                          <span
                            className={`stock-dot ${
                              product.available ? 'stock-in' : 'stock-out'
                            }`}
                          >
                            {product.available ? 'In stock' : 'Sold out'}
                          </span>
                        </div>
                        <h3>{product.name}</h3>
                        <p className="product-price">
                          {formatPrice(product.price, settingsForm.currency || 'MK')}
                        </p>
                        <div className="admin-product-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openEditProductModal(product)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleToggleAvailability(product)}
                          >
                            {product.available ? 'Mark Sold Out' : 'Restock'}
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Delete product"
                            aria-label={`Delete ${product.name}`}
                            onClick={() => handleDeleteProduct(product)}
                          >
                            <IconTrash size={15} />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {tab === 'settings' && (
              <section className="admin-settings-grid">
                <form className="admin-panel-card" onSubmit={handleSaveSettings}>
                  <h2>Store Settings</h2>
                  <p className="muted-copy">
                    Changes save to MySQL and update the live storefront immediately.
                  </p>
                  <div className="two-col">
                    <div className="field-group">
                      <label className="field-label">Store name</label>
                      <input
                        value={settingsForm.store_name || ''}
                        onChange={(e) =>
                          setSettingsForm((s) => ({ ...s, store_name: e.target.value }))
                        }
                        required
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Currency code</label>
                      <input
                        value={settingsForm.currency || ''}
                        onChange={(e) =>
                          setSettingsForm((s) => ({ ...s, currency: e.target.value }))
                        }
                        required
                      />
                    </div>
                  </div>
                  <div className="field-group">
                    <label className="field-label">Tagline</label>
                    <input
                      value={settingsForm.tagline || ''}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, tagline: e.target.value }))
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Top announcement banner</label>
                    <input
                      value={settingsForm.announcement || ''}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, announcement: e.target.value }))
                      }
                    />
                  </div>
                  <div className="two-col">
                    <div className="field-group">
                      <label className="field-label">WhatsApp number (with country code)</label>
                      <input
                        value={settingsForm.whatsapp_number || ''}
                        onChange={(e) =>
                          setSettingsForm((s) => ({
                            ...s,
                            whatsapp_number: e.target.value,
                          }))
                        }
                        placeholder="265888864266"
                        required
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Display phone number</label>
                      <input
                        value={settingsForm.display_phone || ''}
                        onChange={(e) =>
                          setSettingsForm((s) => ({ ...s, display_phone: e.target.value }))
                        }
                        placeholder="+265 88 886 4266"
                      />
                    </div>
                  </div>
                  <div className="two-col">
                    <div className="field-group">
                      <label className="field-label">Airtel Money number</label>
                      <input
                        value={settingsForm.airtel_number || ''}
                        onChange={(e) =>
                          setSettingsForm((s) => ({ ...s, airtel_number: e.target.value }))
                        }
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">TNM Mpamba number</label>
                      <input
                        value={settingsForm.tnm_number || ''}
                        onChange={(e) =>
                          setSettingsForm((s) => ({ ...s, tnm_number: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                  <div className="field-group">
                    <label className="field-label">Location</label>
                    <input
                      value={settingsForm.location || ''}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, location: e.target.value }))
                      }
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={savingSettings}
                  >
                    <IconCheck size={16} />
                    {savingSettings ? 'Saving...' : 'Save Store Settings'}
                  </button>
                </form>

                <form className="admin-panel-card" onSubmit={handleChangePassword}>
                  <h2>Admin Account</h2>
                  <p className="muted-copy">
                    Signed in as <strong>{user.email}</strong>.
                  </p>
                  {pwError && <p className="form-error">{pwError}</p>}
                  {pwMessage && <p className="form-success">{pwMessage}</p>}
                  <div className="field-group">
                    <label className="field-label">Current password</label>
                    <input
                      type="password"
                      value={pwForm.current_password}
                      onChange={(e) =>
                        setPwForm((p) => ({ ...p, current_password: e.target.value }))
                      }
                      required
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">New password (8+ characters)</label>
                    <input
                      type="password"
                      minLength={8}
                      value={pwForm.new_password}
                      onChange={(e) =>
                        setPwForm((p) => ({ ...p, new_password: e.target.value }))
                      }
                      required
                    />
                  </div>
                  <button type="submit" className="btn btn-secondary">
                    Update Password
                  </button>
                </form>
              </section>
            )}
          </>
        )}
      </main>

      {productModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setProductModalOpen(false);
          }}
        >
          <section
            className="modal checkout-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-edit-title"
          >
            <button
              type="button"
              className="modal-close"
              aria-label="Close product editor"
              onClick={() => setProductModalOpen(false)}
            >
              <IconClose />
            </button>
            <span className="eyebrow-tag">
              {productForm.id ? 'Edit Product' : 'New Product'}
            </span>
            <h2 id="product-edit-title">
              {productForm.id ? productForm.name : 'Add Crochet Item'}
            </h2>

            <form onSubmit={handleSaveProduct}>
              <div className="two-col">
                <div className="field-group">
                  <label className="field-label">Product name *</label>
                  <input
                    value={productForm.name}
                    onChange={(e) =>
                      setProductForm((f) => ({ ...f, name: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Category</label>
                  <select
                    className="admin-select"
                    value={productForm.category}
                    onChange={(e) =>
                      setProductForm((f) => ({ ...f, category: e.target.value }))
                    }
                  >
                    {adminCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="two-col">
                <div className="field-group">
                  <label className="field-label">
                    Price ({settingsForm.currency || 'MK'}) — leave blank for “Ask for price”
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={productForm.price}
                    onChange={(e) =>
                      setProductForm((f) => ({ ...f, price: e.target.value }))
                    }
                    placeholder="e.g. 15000"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Badge (optional)</label>
                  <input
                    value={productForm.badge}
                    onChange={(e) =>
                      setProductForm((f) => ({ ...f, badge: e.target.value }))
                    }
                    placeholder="Bestseller, New, Popular..."
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">Description</label>
                <textarea
                  className="admin-textarea"
                  rows={3}
                  value={productForm.description}
                  onChange={(e) =>
                    setProductForm((f) => ({ ...f, description: e.target.value }))
                  }
                  placeholder="Describe yarn feel, fit, and custom options..."
                />
              </div>

              <div className="field-group">
                <label className="field-label">Colour options (comma-separated)</label>
                <input
                  value={productForm.colorOptionsText}
                  onChange={(e) =>
                    setProductForm((f) => ({
                      ...f,
                      colorOptionsText: e.target.value,
                    }))
                  }
                  placeholder="Black & White, Pink, Custom Colours"
                />
              </div>

              <div className="field-group">
                <label className="field-label">Photo upload (JPG, PNG, WebP · max 5 MB)</label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImageUpload}
                  disabled={uploadingImage}
                />
                {uploadingImage && <small className="muted-copy">Uploading...</small>}
              </div>

              <div className="field-group">
                <label className="field-label">Or image URL / path</label>
                <input
                  value={productForm.image_url}
                  onChange={(e) =>
                    setProductForm((f) => ({ ...f, image_url: e.target.value }))
                  }
                  placeholder="./images/IMG-20261216-WA0051.jpg or https://..."
                />
                {productForm.image_url && (
                  <img
                    src={resolveAssetUrl(productForm.image_url)}
                    alt="Preview"
                    className="admin-upload-preview"
                  />
                )}
              </div>

              <div className="admin-inline-toggle">
                <label>
                  <input
                    type="checkbox"
                    checked={productForm.available}
                    onChange={(e) =>
                      setProductForm((f) => ({ ...f, available: e.target.checked }))
                    }
                  />{' '}
                  Available for customers to order
                </label>
              </div>

              <div className="modal-actions">
                <button
                  type="submit"
                  className="btn btn-primary btn-block"
                  disabled={savingProduct || uploadingImage}
                >
                  {savingProduct
                    ? 'Saving...'
                    : productForm.id
                      ? 'Save Changes'
                      : 'Add Product'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
