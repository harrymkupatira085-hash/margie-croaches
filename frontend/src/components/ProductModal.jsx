import { useEffect, useState } from 'react';
import { buildWhatsAppUrl, formatPrice } from '../utils/format.js';
import { IconBag, IconClose, IconWhatsApp } from './Icons.jsx';

export default function ProductModal({ product, store, onClose, onAddToCart }) {
  const [selectedColor, setSelectedColor] = useState(
    product?.colorOptions?.[0] || ''
  );
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');

  useEffect(() => {
    setSelectedColor(product?.colorOptions?.[0] || '');
    setQuantity(1);
    setNote('');
  }, [product]);

  useEffect(() => {
    function handleKey(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  if (!product) return null;

  const quickWhatsAppText = [
    `Hello Margie Crochets! I'd like to ask about / order:`,
    `• ${quantity} x ${product.name}`,
    selectedColor ? `• Colour: ${selectedColor}` : null,
    note.trim() ? `• Size / note: ${note.trim()}` : null,
    '',
    'Please confirm price and availability. Thank you!',
  ]
    .filter(Boolean)
    .join('\n');

  function handleSubmit(e) {
    e.preventDefault();
    onAddToCart(product, {
      quantity,
      color: selectedColor,
      note: note.trim(),
    });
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
        className="modal product-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
      >
        <button
          type="button"
          className="modal-close"
          aria-label="Close product details"
          onClick={onClose}
        >
          <IconClose />
        </button>

        <div className="product-modal-grid">
          <div className="product-modal-media">
            <img src={product.image} alt={product.name} />
            {product.badge && <span className="card-badge">{product.badge}</span>}
          </div>

          <form className="product-modal-body" onSubmit={handleSubmit}>
            <span className="eyebrow-tag">{product.category}</span>
            <h2 id="product-modal-title">{product.name}</h2>
            <p className="modal-price">{formatPrice(product.price, store?.currency)}</p>
            <p className="modal-description">{product.description}</p>

            {product.colorOptions?.length > 0 && (
              <div className="field-group">
                <span className="field-label">Preferred colour / style</span>
                <div className="chip-row">
                  {product.colorOptions.map((option) => (
                    <button
                      type="button"
                      key={option}
                      className={`chip ${selectedColor === option ? 'chip-active' : ''}`}
                      onClick={() => setSelectedColor(option)}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="field-row">
              <div className="field-group">
                <span className="field-label">Quantity</span>
                <div className="stepper">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  >
                    −
                  </button>
                  <span>{quantity}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="product-note">
                Size or custom note <span className="optional">(optional)</span>
              </label>
              <input
                id="product-note"
                type="text"
                maxLength={180}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Medium fit, waist 28 in, extra bow..."
              />
            </div>

            {product.available ? (
              <div className="modal-actions">
                <button type="submit" className="btn btn-primary btn-block">
                  <IconBag size={18} />
                  Add to Bag
                </button>
                <a
                  className="btn btn-whatsapp btn-block"
                  href={buildWhatsAppUrl(quickWhatsAppText, store?.whatsappNumber)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <IconWhatsApp size={18} />
                  Ask / Order on WhatsApp
                </a>
              </div>
            ) : (
              <p className="sold-out-banner">Currently sold out — check back soon!</p>
            )}
          </form>
        </div>
      </section>
    </div>
  );
}
