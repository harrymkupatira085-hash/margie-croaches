import { useEffect, useState } from 'react';
import { apiRequest } from '../utils/api.js';
import { formatPrice } from '../utils/format.js';
import { IconCheck, IconClose, IconSearch } from './Icons.jsx';

const STATUS_META = {
  pending: { label: 'Pending Review', step: 1, tone: 'status-pending' },
  confirmed: { label: 'Confirmed', step: 2, tone: 'status-confirmed' },
  making: { label: 'Being Crocheted', step: 3, tone: 'status-making' },
  completed: { label: 'Ready / Completed', step: 4, tone: 'status-completed' },
  unavailable: { label: 'Unavailable', step: 0, tone: 'status-danger' },
  cancelled: { label: 'Cancelled', step: 0, tone: 'status-danger' },
};

const TIMELINE = ['Pending', 'Confirmed', 'Making', 'Completed'];

export default function TrackOrderModal({ isOpen, onClose, currency = 'MK' }) {
  const [code, setCode] = useState('');
  const [contact, setContact] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  async function handleLookup(e) {
    e.preventDefault();
    setError('');
    setOrder(null);
    if (!code.trim() || !contact.trim()) {
      setError('Enter both your order code and phone/email.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest(
        `track&code=${encodeURIComponent(code.trim())}&contact=${encodeURIComponent(
          contact.trim()
        )}`
      );
      setOrder(data.order);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const meta = order ? STATUS_META[order.status] || STATUS_META.pending : null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="modal track-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="track-title"
      >
        <button
          type="button"
          className="modal-close"
          aria-label="Close order tracker"
          onClick={onClose}
        >
          <IconClose />
        </button>

        <span className="eyebrow-tag">Live Order Status</span>
        <h2 id="track-title">Track Your Order</h2>
        <p className="muted-copy">
          Enter the order code shown at checkout (e.g. <strong>MC-0001</strong>) and
          the phone number or email you ordered with.
        </p>

        <form onSubmit={handleLookup} className="track-form">
          <div className="two-col">
            <div className="field-group">
              <label className="field-label" htmlFor="track-code">
                Order code
              </label>
              <input
                id="track-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="MC-0001"
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="track-contact">
                Phone or email
              </label>
              <input
                id="track-contact"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="0999 000 000"
                required
              />
            </div>
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            <IconSearch size={17} />
            {loading ? 'Checking...' : 'Check Order Status'}
          </button>
        </form>

        {order && meta && (
          <div className="track-result">
            <div className="track-result-head">
              <div>
                <small>Order Code</small>
                <strong>{order.order_code}</strong>
              </div>
              <span className={`status-pill ${meta.tone}`}>{meta.label}</span>
            </div>

            {meta.step > 0 && (
              <div className="track-timeline">
                {TIMELINE.map((label, idx) => {
                  const active = idx + 1 <= meta.step;
                  return (
                    <div
                      key={label}
                      className={`track-step ${active ? 'track-step-active' : ''}`}
                    >
                      <span className="track-dot">
                        {active ? <IconCheck size={12} /> : idx + 1}
                      </span>
                      <small>{label}</small>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="checkout-summary" style={{ marginBottom: 0 }}>
              <ul>
                {order.items.map((item) => (
                  <li key={item.id}>
                    <span>
                      <strong>{item.quantity} ×</strong> {item.product_name}
                      {item.color ? ` · ${item.color}` : ''}
                      {item.note ? ` (${item.note})` : ''}
                    </span>
                    <span>
                      {item.unit_price !== null
                        ? formatPrice(item.unit_price * item.quantity, currency)
                        : 'Quote'}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="checkout-total-row">
                <span>Delivery to</span>
                <strong>{order.delivery_location}</strong>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
