import { useEffect, useState } from 'react';
import { apiRequest, getBackendMode } from '../utils/api.js';
import { placeFirebaseOrder } from '../utils/firebaseApi.js';
import {
  buildOrderMessage,
  buildWhatsAppUrl,
  formatPrice,
  getCartSummary,
} from '../utils/format.js';
import {
  IconCheck,
  IconClose,
  IconCopy,
  IconMapPin,
  IconWhatsApp,
} from './Icons.jsx';

export default function CheckoutModal({
  isOpen,
  items,
  store,
  onClose,
  onClearCart,
  onNotify,
}) {
  const [customerName, setCustomerName] = useState('');
  const [contact, setContact] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(store.payments[0].id);
  const [mapQuery, setMapQuery] = useState('');
  const [mapSearch, setMapSearch] = useState(store.location || 'Malawi');
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState('');
  const [submitted, setSubmitted] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSubmitted(null);
    function handleKey(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const { subtotal, unpricedCount } = getCartSummary(items);

  async function copyText(text, label, key) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      onNotify(`${label} copied`);
      setTimeout(() => setCopiedId(''), 2000);
    } catch {
      onNotify(`${label}: ${text}`);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const cleanName = customerName.trim();
    const cleanContact = contact.trim();
    const cleanLocation = deliveryLocation.trim();

    if (!cleanName) {
      setError('Please enter your name.');
      return;
    }
    if (cleanContact.length < 7) {
      setError('Please enter a valid phone number or email address.');
      return;
    }
    if (!cleanLocation) {
      setError('Please enter your delivery area or nearby landmark.');
      return;
    }

    setError('');
    setSubmitting(true);

    const mode = getBackendMode();

    if (mode === 'static') {
      const message = buildOrderMessage({
        items,
        customerName: cleanName,
        contact: cleanContact,
        paymentMethod,
        deliveryLocation: cleanLocation,
        orderNotes,
        store,
      });
      const url = buildWhatsAppUrl(message, store.whatsappNumber);
      setSubmitted({
        saved: false,
        warning:
          'Tap the WhatsApp button below to send your ready-made order directly to Margie.',
        orderCode: null,
        message,
        url,
      });
      setSubmitting(false);
      return;
    }

    if (mode === 'firebase') {
      try {
        const data = await placeFirebaseOrder({
          items,
          customerName: cleanName,
          contact: cleanContact,
          paymentMethod,
          deliveryLocation: cleanLocation,
          orderNotes,
          store,
        });
        setSubmitted({
          saved: true,
          orderCode: data.order_code,
          message: data.message,
          url: data.whatsapp,
        });
        onClearCart();
        onNotify(`Order ${data.order_code} saved!`);
      } catch (err) {
        setError(err.message || 'Could not save order. Please try again.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    try {
      const data = await apiRequest('orders', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: cleanName,
          contact: cleanContact,
          payment_method: paymentMethod,
          delivery_location: cleanLocation,
          order_notes: orderNotes.trim(),
          items: items.map((item) => ({
            product_id: item.id,
            quantity: item.quantity,
            color: item.color || '',
            note: item.note || '',
          })),
        }),
      });

      setSubmitted({
        saved: true,
        orderCode: data.order_code,
        message: data.message,
        url: data.whatsapp,
      });
      onClearCart();
      onNotify(`Order ${data.order_code} saved!`);
    } catch (err) {
      // If the user explicitly gets a validation error from the backend (4xx), display it.
      if (err.status && err.status >= 400 && err.status < 500) {
        setError(err.message);
      } else {
        // Fallback when Apache/MySQL isn't started so the shopper isn't blocked.
        const message = buildOrderMessage({
          items,
          customerName: cleanName,
          contact: cleanContact,
          paymentMethod,
          deliveryLocation: cleanLocation,
          orderNotes,
          store,
        });
        const url = buildWhatsAppUrl(message, store.whatsappNumber);
        setSubmitted({
          saved: false,
          warning:
            'Could not save to the database right now (is XAMPP running?), so we prepared a direct WhatsApp order instead.',
          orderCode: null,
          message,
          url,
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleDone() {
    onClearCart();
    setCustomerName('');
    setContact('');
    setMapQuery('');
    setMapSearch(store.location || 'Malawi');
    setDeliveryLocation('');
    setOrderNotes('');
    setSubmitted(null);
    onClose();
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="modal checkout-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-title"
      >
        <button
          type="button"
          className="modal-close"
          aria-label="Close checkout"
          onClick={onClose}
        >
          <IconClose />
        </button>

        {submitted ? (
          <div className="checkout-success">
            <div className="success-badge">
              <IconCheck size={28} />
            </div>
            <h2 id="checkout-title">
              {submitted.orderCode
                ? `Order ${submitted.orderCode} Placed!`
                : 'Your order is ready!'}
            </h2>
            <p className="muted">
              {submitted.saved ? (
                <>
                  Your order has been saved with code{' '}
                  <strong>{submitted.orderCode}</strong>. You can track it anytime,
                  and tap below to also send it on WhatsApp for fastest confirmation.
                </>
              ) : (
                submitted.warning
              )}
            </p>

            <pre className="order-preview">{submitted.message}</pre>

            <div className="modal-actions">
              <a
                href={submitted.url}
                target="_blank"
                rel="noreferrer"
                className="btn btn-whatsapp btn-block"
              >
                <IconWhatsApp size={18} />
                Send Order on WhatsApp
              </a>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => copyText(submitted.message, 'Order message', 'msg')}
              >
                {copiedId === 'msg' ? <IconCheck size={16} /> : <IconCopy size={16} />}
                {copiedId === 'msg' ? 'Copied Order Message' : 'Copy Order Message'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-block btn-sm"
                onClick={handleDone}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            <span className="eyebrow-tag">No Account Needed · Saved + WhatsApp</span>
            <h2 id="checkout-title">Complete Your Order</h2>

            <div className="checkout-summary">
              <ul>
                {items.map((item) => (
                  <li key={item.key}>
                    <span>
                      <strong>{item.quantity} ×</strong> {item.name}
                      {item.color ? ` · ${item.color}` : ''}
                      {item.note ? ` (${item.note})` : ''}
                    </span>
                    <span>
                      {typeof item.price === 'number'
                        ? formatPrice(item.price * item.quantity, store.currency)
                        : 'Ask for price'}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="checkout-total-row">
                <span>Estimated total</span>
                <strong>
                  {subtotal > 0
                    ? formatPrice(subtotal, store.currency)
                    : 'Confirmed on WhatsApp'}
                </strong>
              </div>
              {unpricedCount > 0 && subtotal > 0 && (
                <p className="summary-hint">
                  + Quote for {unpricedCount} custom item(s) will be confirmed on WhatsApp.
                </p>
              )}
            </div>

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            <form onSubmit={handleSubmit} noValidate>
              <div className="two-col">
                <div className="field-group">
                  <label className="field-label" htmlFor="checkout-name">
                    Your name *
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    maxLength={100}
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Chifundo Banda"
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="checkout-contact">
                    Phone or email *
                  </label>
                  <input
                    id="checkout-contact"
                    type="text"
                    maxLength={190}
                    autoComplete="tel"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="e.g. 0999 000 000"
                    required
                  />
                </div>
              </div>

              <fieldset className="payment-box">
                <legend>Choose payment method</legend>
                <div className="payment-grid">
                  {store.payments.map((method) => (
                    <div
                      key={method.id}
                      className={`payment-card ${
                        paymentMethod === method.id ? 'payment-card-active' : ''
                      }`}
                    >
                      <label className="payment-radio">
                        <input
                          type="radio"
                          name="payment"
                          value={method.id}
                          checked={paymentMethod === method.id}
                          onChange={() => setPaymentMethod(method.id)}
                        />
                        <span>
                          <strong>{method.label}</strong>
                          <small>{method.number}</small>
                        </span>
                      </label>
                      <button
                        type="button"
                        className="copy-pill"
                        onClick={() =>
                          copyText(method.number, `${method.label} number`, method.id)
                        }
                      >
                        {copiedId === method.id ? (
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
                <p className="field-hint">
                  Send payment after Margie confirms your order total. Keep your
                  confirmation SMS handy for quick verification.
                </p>
              </fieldset>

              <div className="map-section">
                <div className="map-heading">
                  <IconMapPin size={18} />
                  <h3>Delivery location</h3>
                </div>
                <div className="map-search-row">
                  <input
                    type="text"
                    value={mapQuery}
                    onChange={(e) => setMapQuery(e.target.value)}
                    placeholder="Search town, area, or landmark (e.g. Area 47, Lilongwe)"
                    aria-label="Search an area in Google Maps"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (mapQuery.trim()) setMapSearch(mapQuery.trim());
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      if (mapQuery.trim()) setMapSearch(mapQuery.trim());
                    }}
                  >
                    Search
                  </button>
                </div>

                <iframe
                  title="Google Maps delivery location preview"
                  loading="lazy"
                  src={`https://maps.google.com/maps?q=${encodeURIComponent(mapSearch)}&output=embed`}
                  referrerPolicy="no-referrer-when-downgrade"
                />

                <div className="map-helper-links">
                  {mapSearch && (
                    <button
                      type="button"
                      className="text-link-btn"
                      onClick={() => setDeliveryLocation(mapSearch)}
                    >
                      Use “{mapSearch}” as delivery address
                    </button>
                  )}
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      mapSearch || deliveryLocation || store.location || 'Malawi'
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-link-btn"
                  >
                    Open Google Maps ↗
                  </a>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="delivery-location">
                    Exact delivery area / landmark *
                  </label>
                  <input
                    id="delivery-location"
                    type="text"
                    maxLength={500}
                    value={deliveryLocation}
                    onChange={(e) => setDeliveryLocation(e.target.value)}
                    placeholder="e.g. Lilongwe, Area 18 near Total filling station"
                    required
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="extra-notes">
                  Extra delivery or gift notes{' '}
                  <span className="optional">(optional)</span>
                </label>
                <input
                  id="extra-notes"
                  type="text"
                  maxLength={250}
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Preferred delivery day, gift wrapping, etc."
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-block btn-lg"
                disabled={submitting}
              >
                {submitting ? 'Placing Order...' : 'Place Order'}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
