import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { STORE as BASE_STORE } from '../data/store.js';
import { getFirebaseServices } from './firebase.js';
import { buildOrderMessage, buildWhatsAppUrl } from './format.js';

export const DEFAULT_STORE_SETTINGS = {
  store_name: BASE_STORE.name,
  tagline: BASE_STORE.tagline,
  location: BASE_STORE.location,
  currency: BASE_STORE.currency,
  announcement: BASE_STORE.announcement,
  whatsapp_number: BASE_STORE.whatsappNumber,
  display_phone: BASE_STORE.displayPhone,
  airtel_number: BASE_STORE.payments[0]?.number || '0888864266',
  tnm_number: BASE_STORE.payments[1]?.number || '0998364366',
};

const VALID_STATUSES = [
  'pending',
  'confirmed',
  'making',
  'completed',
  'unavailable',
  'cancelled',
];

const SETTINGS_KEYS = Object.keys(DEFAULT_STORE_SETTINGS);

function requireServices() {
  const services = getFirebaseServices();
  if (!services.db || !services.auth) {
    throw new Error('Firebase is not configured yet.');
  }
  return services;
}

function normalizePhoneForWhatsApp(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('0')) {
    return `265${digits.slice(1)}`;
  }
  return digits;
}

function normalizeContactForKey(raw) {
  const trimmed = String(raw || '').trim().toLowerCase();
  if (trimmed.includes('@')) return `email:${trimmed}`;
  const digits = trimmed.replace(/\D/g, '');
  return `phone:${digits.length >= 7 ? digits.slice(-7) : digits}`;
}

export async function computeTrackingKey(orderCode, contact) {
  const normalized = `${String(orderCode || '').trim().toUpperCase()}::${normalizeContactForKey(contact)}`;
  const bytes = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateOrderCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(5);
  crypto.getRandomValues(buf);
  let suffix = '';
  for (let i = 0; i < buf.length; i += 1) {
    suffix += alphabet[buf[i] % alphabet.length];
  }
  return `MC-${suffix}`;
}

function formatFirebaseError(err, fallback = 'Something went wrong. Please try again.') {
  const code = err?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists.';
  }
  if (code === 'auth/weak-password') {
    return 'Password should be at least 8 characters.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'permission-denied') {
    return 'Permission denied by Firestore security rules. Check that your rules are deployed.';
  }
  return err?.message || fallback;
}

function formatProductDoc(docSnap) {
  const data = docSnap.data() || {};
  const imageUrl = String(data.image_url || data.image || '');
  return {
    id: docSnap.id,
    name: String(data.name || ''),
    category: String(data.category || 'Beanies'),
    price: data.price === null || data.price === undefined || data.price === '' ? null : Number(data.price),
    available: Boolean(data.available),
    image: imageUrl,
    image_url: imageUrl,
    badge: data.badge ? String(data.badge) : null,
    description: String(data.description || ''),
    colorOptions: Array.isArray(data.colorOptions) ? data.colorOptions.map(String) : [],
    sort_order: Number(data.sort_order) || 0,
  };
}

function buildCustomerStatusWhatsApp(order, storeName) {
  const contact = String(order.contact || '').trim();
  if (!/^[+()\d\s.-]+$/.test(contact)) return null;
  const phone = normalizePhoneForWhatsApp(contact);
  if (phone.length < 9) return null;
  const code = order.order_code || order.id;
  const statusMessages = {
    pending: `your order ${code} is pending review.`,
    confirmed: `your order ${code} has been confirmed! We will start preparing it once payment is verified.`,
    making: `great news! Margie is now crocheting your order ${code}.`,
    completed: `your order ${code} is ready / completed! Thank you for supporting ${storeName}.`,
    unavailable: `sorry, one or more items in order ${code} are currently unavailable. Let's chat about alternatives!`,
    cancelled: `your order ${code} has been cancelled. Let us know if you need help placing a new order.`,
  };
  const line = statusMessages[order.status] || `your order ${code} status is now ${order.status}.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(`Hello ${order.customer_name}, ${line}`)}`;
}

function waitForAuthReady(auth) {
  if (typeof auth.authStateReady === 'function') {
    return auth.authStateReady().then(() => auth.currentUser);
  }
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();
      resolve(user);
    });
  });
}

// ---------- AUTH ----------
export async function checkFirebaseSession() {
  const { auth, db } = requireServices();
  const [setupSnap, currentUser] = await Promise.all([
    getDoc(doc(db, 'config', 'admin_setup')),
    waitForAuthReady(auth),
  ]);
  const hasAdmin = setupSnap.exists() && Boolean(setupSnap.data()?.initialized);

  if (!currentUser) {
    return { user: null, has_admin: hasAdmin };
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
    if (adminSnap.exists() && adminSnap.data()?.role === 'admin') {
      const data = adminSnap.data();
      return {
        user: {
          id: currentUser.uid,
          full_name: data.full_name || 'Admin',
          phone: data.phone || '',
          email: data.email || currentUser.email || '',
          role: 'admin',
        },
        has_admin: true,
      };
    }
  } catch {
    // Non-admin user signed in
  }
  return { user: null, has_admin: hasAdmin };
}

export async function setupFirebaseAdmin({ full_name, phone, email, password }) {
  const { auth, db } = requireServices();
  const cleanName = String(full_name || '').trim();
  const cleanPhone = String(phone || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');

  if (!cleanName || !cleanEmail.includes('@') || cleanPassword.length < 8) {
    throw new Error('Enter your name, a valid email, and a password of at least 8 characters.');
  }

  const setupSnap = await getDoc(doc(db, 'config', 'admin_setup'));
  if (setupSnap.exists()) {
    throw new Error('An admin account already exists. Please sign in instead.');
  }

  let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, cleanEmail, cleanPassword);
    const now = new Date().toISOString();
    const batch = writeBatch(db);
    batch.set(doc(db, 'admins', cred.user.uid), {
      full_name: cleanName.slice(0, 100),
      phone: cleanPhone.slice(0, 30),
      email: cleanEmail.slice(0, 190),
      role: 'admin',
      created_at: now,
    });
    batch.set(doc(db, 'config', 'admin_setup'), {
      initialized: true,
      created_at: now,
    });
    await batch.commit();

    return {
      user: {
        id: cred.user.uid,
        full_name: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        role: 'admin',
      },
    };
  } catch (err) {
    if (cred?.user) {
      try {
        await deleteUser(cred.user);
      } catch {
        // Ignore cleanup failure
      }
    }
    throw new Error(formatFirebaseError(err, 'Could not create admin account.'));
  }
}

export async function loginFirebaseAdmin({ email, password }) {
  const { auth, db } = requireServices();
  try {
    const cred = await signInWithEmailAndPassword(
      auth,
      String(email || '').trim().toLowerCase(),
      String(password || '')
    );
    const adminSnap = await getDoc(doc(db, 'admins', cred.user.uid));
    if (!adminSnap.exists() || adminSnap.data()?.role !== 'admin') {
      await signOut(auth);
      throw new Error('This account does not have admin access.');
    }
    const data = adminSnap.data();
    return {
      user: {
        id: cred.user.uid,
        full_name: data.full_name || 'Admin',
        phone: data.phone || '',
        email: data.email || cred.user.email || '',
        role: 'admin',
      },
    };
  } catch (err) {
    throw new Error(formatFirebaseError(err, 'Incorrect email or password.'));
  }
}

export async function logoutFirebaseAdmin() {
  const { auth } = requireServices();
  await signOut(auth);
}

export async function changeFirebasePassword({ current_password, new_password }) {
  const { auth } = requireServices();
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Please sign in again before changing your password.');
  }
  if (String(new_password || '').length < 8) {
    throw new Error('New password must be at least 8 characters.');
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, String(current_password || ''));
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, String(new_password));
    return { ok: true };
  } catch (err) {
    throw new Error(formatFirebaseError(err, 'Could not update password.'));
  }
}

// ---------- SETTINGS ----------
export async function fetchFirebaseSettings() {
  const { db } = requireServices();
  const snap = await getDoc(doc(db, 'settings', 'store'));
  if (!snap.exists()) {
    return { settings: { ...DEFAULT_STORE_SETTINGS } };
  }
  const raw = snap.data() || {};
  const settings = { ...DEFAULT_STORE_SETTINGS };
  for (const key of SETTINGS_KEYS) {
    if (raw[key] !== undefined && raw[key] !== null) {
      settings[key] = String(raw[key]);
    }
  }
  return { settings };
}

export async function saveFirebaseSettings(payload) {
  const { db } = requireServices();
  const next = {};
  for (const key of SETTINGS_KEYS) {
    let val = String(payload[key] ?? DEFAULT_STORE_SETTINGS[key] ?? '').trim();
    if (key === 'whatsapp_number') {
      val = normalizePhoneForWhatsApp(val);
      if (val.length < 9 || val.length > 16) {
        throw new Error('Enter a valid WhatsApp number (e.g. 265888864266).');
      }
    }
    if (!val && (key === 'store_name' || key === 'currency')) {
      throw new Error('Store name and currency cannot be empty.');
    }
    next[key] = val.slice(0, 500);
  }
  next.updated_at = new Date().toISOString();
  try {
    await setDoc(doc(db, 'settings', 'store'), next, { merge: true });
  } catch (err) {
    throw new Error(formatFirebaseError(err, 'Could not save store settings.'));
  }
  return fetchFirebaseSettings();
}

// ---------- PRODUCTS ----------
export async function fetchFirebaseProducts() {
  const { db } = requireServices();
  const snap = await getDocs(query(collection(db, 'products'), orderBy('sort_order', 'asc')));
  const products = snap.docs.map(formatProductDoc);
  return { products };
}

function sanitizeProductPayload(payload, includeCreatedAt = false) {
  const name = String(payload.name || '').trim();
  if (!name || name.length > 150) {
    throw new Error('Enter a product name (up to 150 characters).');
  }
  const priceRaw = payload.price;
  const price =
    priceRaw === '' || priceRaw === null || priceRaw === undefined
      ? null
      : Math.max(0, Number(priceRaw));
  if (price !== null && Number.isNaN(price)) {
    throw new Error('Price must be a valid number.');
  }
  const imageUrl = String(payload.image_url ?? payload.image ?? '').trim();
  if (imageUrl.length > 500000) {
    throw new Error('Image data is too large. Please upload a smaller image or use a URL.');
  }
  const colorOptions = Array.isArray(payload.colorOptions)
    ? payload.colorOptions.map((s) => String(s).trim()).filter(Boolean).slice(0, 12)
    : [];
  const badge = String(payload.badge || '').trim().slice(0, 40) || null;
  const now = new Date().toISOString();

  const docData = {
    name,
    category: String(payload.category || 'Beanies').trim().slice(0, 80) || 'Beanies',
    price,
    available: Boolean(payload.available ?? true),
    image_url: imageUrl,
    badge,
    description: String(payload.description || '').trim().slice(0, 2000),
    colorOptions,
    sort_order: Number.isFinite(Number(payload.sort_order)) ? Number(payload.sort_order) : 0,
    updated_at: now,
  };
  if (includeCreatedAt) {
    docData.created_at = now;
  }
  return docData;
}

export async function createFirebaseProduct(payload) {
  const { db } = requireServices();
  const data = sanitizeProductPayload(payload, true);
  try {
    const ref = await addDoc(collection(db, 'products'), data);
    const snap = await getDoc(ref);
    return { ok: true, product: formatProductDoc(snap) };
  } catch (err) {
    throw new Error(formatFirebaseError(err, 'Could not add product.'));
  }
}

export async function updateFirebaseProduct(id, payload) {
  const { db } = requireServices();
  const ref = doc(db, 'products', String(id));
  const now = new Date().toISOString();

  try {
    // Allow partial toggles (e.g. { available: false })
    const keys = Object.keys(payload || {});
    if (keys.length === 1 && keys[0] === 'available') {
      await updateDoc(ref, { available: Boolean(payload.available), updated_at: now });
    } else {
      const data = sanitizeProductPayload(payload, false);
      await updateDoc(ref, data);
    }
    const snap = await getDoc(ref);
    return { ok: true, product: formatProductDoc(snap) };
  } catch (err) {
    throw new Error(formatFirebaseError(err, 'Could not update product.'));
  }
}

export async function deleteFirebaseProduct(id) {
  const { db } = requireServices();
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'products', String(id)));
    await batch.commit();
    return { ok: true };
  } catch (err) {
    throw new Error(formatFirebaseError(err, 'Could not delete product.'));
  }
}

export async function seedFirebaseDefaults(seedProducts, seedStore = BASE_STORE) {
  const { db } = requireServices();
  const now = new Date().toISOString();
  const batch = writeBatch(db);

  seedProducts.forEach((product, idx) => {
    const ref = doc(collection(db, 'products'));
    batch.set(ref, {
      name: String(product.name).slice(0, 150),
      category: String(product.category || 'Beanies').slice(0, 80),
      price: typeof product.price === 'number' ? product.price : null,
      available: Boolean(product.available ?? true),
      image_url: String(product.image || ''),
      badge: product.badge ? String(product.badge).slice(0, 40) : null,
      description: String(product.description || '').slice(0, 2000),
      colorOptions: Array.isArray(product.colorOptions) ? product.colorOptions.slice(0, 12) : [],
      sort_order: idx + 1,
      created_at: now,
      updated_at: now,
    });
  });

  batch.set(
    doc(db, 'settings', 'store'),
    {
      store_name: seedStore.name,
      tagline: seedStore.tagline,
      location: seedStore.location,
      currency: seedStore.currency,
      announcement: seedStore.announcement,
      whatsapp_number: normalizePhoneForWhatsApp(seedStore.whatsappNumber),
      display_phone: seedStore.displayPhone,
      airtel_number: seedStore.payments?.[0]?.number || '0888864266',
      tnm_number: seedStore.payments?.[1]?.number || '0998364366',
      updated_at: now,
    },
    { merge: true }
  );

  try {
    await batch.commit();
    return { ok: true };
  } catch (err) {
    throw new Error(formatFirebaseError(err, 'Could not seed default catalog.'));
  }
}

// ---------- ORDERS ----------
export async function placeFirebaseOrder({
  items,
  customerName,
  contact,
  paymentMethod,
  deliveryLocation,
  orderNotes,
  store = BASE_STORE,
}) {
  const { db } = requireServices();
  const cleanName = String(customerName || '').trim().slice(0, 100);
  const cleanContact = String(contact || '').trim().slice(0, 190);
  const cleanLocation = String(deliveryLocation || '').trim().slice(0, 500);
  const cleanNotes = String(orderNotes || '').trim().slice(0, 500);

  if (!cleanName || cleanContact.length < 7 || !cleanLocation) {
    throw new Error('Please fill in your name, contact details, and delivery location.');
  }
  if (!['airtel', 'tnm'].includes(paymentMethod)) {
    throw new Error('Choose Airtel Money or TNM Mpamba.');
  }
  if (!Array.isArray(items) || items.length < 1 || items.length > 30) {
    throw new Error('Add at least one item to your order.');
  }

  // Re-verify items against live Firestore catalog when product IDs are Firestore doc IDs
  const preparedItems = [];
  let estimatedTotal = 0;
  let hasUnpriced = false;

  for (let i = 0; i < items.length; i += 1) {
    const entry = items[i];
    const quantity = Math.min(50, Math.max(1, Number(entry.quantity) || 1));
    let productName = String(entry.name || 'Crochet item').slice(0, 150);
    let unitPrice =
      typeof entry.price === 'number' && !Number.isNaN(entry.price) ? entry.price : null;

    if (entry.id !== undefined && entry.id !== null) {
      const prodSnap = await getDoc(doc(db, 'products', String(entry.id)));
      if (prodSnap.exists()) {
        const prod = prodSnap.data();
        if (!prod.available) {
          throw new Error(`${prod.name} is currently sold out.`);
        }
        productName = String(prod.name || productName).slice(0, 150);
        unitPrice =
          prod.price === null || prod.price === undefined || prod.price === ''
            ? null
            : Number(prod.price);
      }
    }

    if (unitPrice === null) {
      hasUnpriced = true;
    } else {
      estimatedTotal += unitPrice * quantity;
    }

    preparedItems.push({
      id: `${i + 1}`,
      product_id: entry.id !== undefined ? String(entry.id) : null,
      product_name: productName,
      unit_price: unitPrice,
      quantity,
      color: entry.color ? String(entry.color).trim().slice(0, 120) : null,
      note: entry.note ? String(entry.note).trim().slice(0, 250) : null,
    });
  }

  const orderCode = generateOrderCode();
  const trackingKey = await computeTrackingKey(orderCode, cleanContact);
  const now = new Date().toISOString();
  const orderRef = doc(collection(db, 'orders'));

  const orderData = {
    order_code: orderCode,
    customer_name: cleanName,
    contact: cleanContact,
    payment_method: paymentMethod,
    delivery_location: cleanLocation,
    order_notes: cleanNotes || null,
    estimated_total: estimatedTotal > 0 ? estimatedTotal : null,
    has_unpriced_items: hasUnpriced,
    status: 'pending',
    tracking_key: trackingKey,
    items: preparedItems,
    created_at: now,
    updated_at: now,
  };

  const trackingData = {
    order_code: orderCode,
    status: 'pending',
    items: preparedItems,
    delivery_location: cleanLocation,
    estimated_total: estimatedTotal > 0 ? estimatedTotal : null,
    has_unpriced_items: hasUnpriced,
    created_at: now,
    updated_at: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(orderRef, orderData);
    batch.set(doc(db, 'order_tracking', trackingKey), trackingData);
    await batch.commit();
  } catch (err) {
    throw new Error(formatFirebaseError(err, 'Could not save order. Please try again.'));
  }

  const message = buildOrderMessage({
    items: preparedItems.map((it) => ({
      name: it.product_name,
      price: it.unit_price,
      quantity: it.quantity,
      color: it.color,
      note: it.note,
    })),
    customerName: cleanName,
    contact: cleanContact,
    paymentMethod,
    deliveryLocation: cleanLocation,
    orderNotes: cleanNotes,
    orderCode,
    store,
  });
  const whatsapp = buildWhatsAppUrl(message, store.whatsappNumber);

  return {
    ok: true,
    order_id: orderRef.id,
    order_code: orderCode,
    message,
    whatsapp,
  };
}

export async function trackFirebaseOrder(code, contact) {
  const { db } = requireServices();
  const cleanCode = String(code || '').trim().toUpperCase();
  const cleanContact = String(contact || '').trim();
  if (!cleanCode || !cleanContact) {
    throw new Error('Enter both your order code and the phone/email used when ordering.');
  }
  const trackingKey = await computeTrackingKey(cleanCode, cleanContact);
  try {
    const snap = await getDoc(doc(db, 'order_tracking', trackingKey));
    if (!snap.exists()) {
      throw new Error('Order not found. Double-check your order code and phone/email.');
    }
    const data = snap.data();
    return {
      order: {
        id: trackingKey,
        order_code: data.order_code,
        status: data.status,
        items: Array.isArray(data.items) ? data.items : [],
        delivery_location: data.delivery_location,
        estimated_total: data.estimated_total ?? null,
        has_unpriced_items: Boolean(data.has_unpriced_items),
        created_at: data.created_at,
        updated_at: data.updated_at || data.created_at,
      },
    };
  } catch (err) {
    throw new Error(formatFirebaseError(err, 'Could not check order status right now.'));
  }
}

export async function fetchFirebaseOrders(storeName = BASE_STORE.name) {
  const { db } = requireServices();
  const snap = await getDocs(query(collection(db, 'orders'), orderBy('created_at', 'desc')));
  const orders = snap.docs.map((docSnap) => {
    const d = docSnap.data();
    const order = {
      id: docSnap.id,
      order_code: d.order_code || docSnap.id,
      customer_name: d.customer_name || '',
      contact: d.contact || '',
      payment_method: d.payment_method || 'airtel',
      delivery_location: d.delivery_location || '',
      order_notes: d.order_notes || null,
      estimated_total: d.estimated_total ?? null,
      has_unpriced_items: Boolean(d.has_unpriced_items),
      status: d.status || 'pending',
      tracking_key: d.tracking_key || '',
      items: Array.isArray(d.items) ? d.items : [],
      created_at: d.created_at || new Date().toISOString(),
      updated_at: d.updated_at || d.created_at || new Date().toISOString(),
    };
    order.whatsapp = buildCustomerStatusWhatsApp(order, storeName);
    return order;
  });
  return { orders };
}

export async function updateFirebaseOrderStatus(order, status, storeName = BASE_STORE.name) {
  const { db } = requireServices();
  if (!VALID_STATUSES.includes(status)) {
    throw new Error('Invalid order status.');
  }
  const now = new Date().toISOString();
  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', String(order.id)), { status, updated_at: now });
  if (order.tracking_key) {
    batch.update(doc(db, 'order_tracking', String(order.tracking_key)), {
      status,
      updated_at: now,
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    throw new Error(formatFirebaseError(err, 'Could not update order status.'));
  }
  const updated = { ...order, status, updated_at: now };
  return {
    ok: true,
    order: updated,
    whatsapp: buildCustomerStatusWhatsApp(updated, storeName),
  };
}

export async function deleteFirebaseOrder(order) {
  const { db } = requireServices();
  const batch = writeBatch(db);
  batch.delete(doc(db, 'orders', String(order.id)));
  if (order.tracking_key) {
    batch.delete(doc(db, 'order_tracking', String(order.tracking_key)));
  }
  try {
    await batch.commit();
    return { ok: true };
  } catch (err) {
    throw new Error(formatFirebaseError(err, 'Could not delete order.'));
  }
}

export function computeFirebaseStats(products, orders) {
  const products_total = products.length;
  const products_in_stock = products.filter((p) => p.available).length;
  const products_sold_out = products_total - products_in_stock;

  const orders_total = orders.length;
  const orders_pending = orders.filter((o) => o.status === 'pending').length;
  const orders_active = orders.filter((o) => o.status === 'confirmed' || o.status === 'making').length;
  const orders_completed = orders.filter((o) => o.status === 'completed').length;
  const estimated_revenue = orders
    .filter((o) => o.status !== 'cancelled' && o.status !== 'unavailable')
    .reduce((sum, o) => sum + (Number(o.estimated_total) || 0), 0);

  return {
    products_total,
    products_in_stock,
    products_sold_out,
    orders_total,
    orders_pending,
    orders_active,
    orders_completed,
    estimated_revenue,
  };
}
