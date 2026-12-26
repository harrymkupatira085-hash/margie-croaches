import { useEffect } from 'react';
import { formatPrice, getCartSummary } from '../utils/format.js';
import { IconBag, IconClose, IconTrash } from './Icons.jsx';

export default function CartDrawer({
  isOpen,
  items,
  currency = 'MK',
  onClose,
  onUpdateQty,
  onRemove,
  onClear,
  onCheckout,
}) {
  useEffect(() => {
    if (!isOpen) return;
    function handleKey(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const { subtotal, totalCount, unpricedCount } = getCartSummary(items);

  return (
    <div
      className="drawer-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="cart-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Your shopping bag"
      >
        <div className="drawer-header">
          <div>
            <h2>Your Bag</h2>
            <p className="drawer-subtitle">
              {totalCount === 0
                ? 'Ready for something handmade'
                : `${totalCount} ${totalCount === 1 ? 'item' : 'items'} selected`}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close bag"
            onClick={onClose}
          >
            <IconClose />
          </button>
        </div>

        <div className="drawer-body">
          {items.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                <IconBag size={28} />
              </div>
              <h3>Your bag is empty</h3>
              <p>Browse our handmade beanies, ruffle hats, skirts, and bags to start an order.</p>
              <button type="button" className="btn btn-primary" onClick={onClose}>
                Continue Shopping
              </button>
            </div>
          ) : (
            <ul className="cart-list">
              {items.map((item) => (
                <li key={item.key} className="cart-item">
                  <img src={item.image} alt={item.name} />
                  <div className="cart-item-info">
                    <div className="cart-item-top">
                      <h3>{item.name}</h3>
                      <button
                        type="button"
                        className="remove-btn"
                        aria-label={`Remove ${item.name}`}
                        onClick={() => onRemove(item.key)}
                      >
                        <IconTrash size={15} />
                      </button>
                    </div>
                    {item.color && <p className="cart-meta">Colour: {item.color}</p>}
                    {item.note && <p className="cart-meta">Note: {item.note}</p>}
                    <div className="cart-item-bottom">
                      <div className="stepper stepper-sm">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => onUpdateQty(item.key, item.quantity - 1)}
                        >
                          −
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={() => onUpdateQty(item.key, item.quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                      <span className="cart-price">
                        {typeof item.price === 'number'
                          ? formatPrice(item.price * item.quantity, currency)
                          : 'Ask for price'}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="drawer-footer">
            <div className="summary-row">
              <span>Estimated total</span>
              <strong>
                {subtotal > 0 ? formatPrice(subtotal, currency) : 'Confirmed on WhatsApp'}
              </strong>
            </div>
            {unpricedCount > 0 && (
              <p className="summary-hint">
                {subtotal > 0
                  ? `+ Quote for ${unpricedCount} custom item(s) will be confirmed on WhatsApp.`
                  : 'Exact prices for your custom pieces will be confirmed on WhatsApp before you pay.'}
              </p>
            )}
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={onCheckout}
            >
              Proceed to Checkout
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-block btn-sm"
              onClick={onClear}
            >
              Clear bag
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
