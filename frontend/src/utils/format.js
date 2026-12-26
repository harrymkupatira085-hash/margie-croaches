import { STORE } from '../data/store.js';

export function formatPrice(price, currency = STORE.currency) {
  if (price === null || price === undefined || price === '') {
    return 'Ask for price';
  }
  return `${currency} ${Number(price).toLocaleString('en-MW')}`;
}

export function getCartSummary(items) {
  let subtotal = 0;
  let totalCount = 0;
  let unpricedCount = 0;

  for (const item of items) {
    totalCount += item.quantity;
    if (typeof item.price === 'number' && !Number.isNaN(item.price)) {
      subtotal += item.price * item.quantity;
    } else {
      unpricedCount += item.quantity;
    }
  }

  return { subtotal, totalCount, unpricedCount };
}

export function buildWhatsAppUrl(message, whatsappNumber = STORE.whatsappNumber) {
  const digits = String(whatsappNumber || STORE.whatsappNumber).replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildGeneralWhatsAppUrl(customText, store = STORE) {
  const text =
    customText ||
    `Hi ${store.name}! I'd like to ask about your handmade crochet items and custom orders.`;
  return buildWhatsAppUrl(text, store.whatsappNumber);
}

export function buildOrderMessage({
  items,
  customerName,
  contact,
  paymentMethod,
  deliveryLocation,
  orderNotes,
  orderCode,
  store = STORE,
}) {
  const payment =
    (store.payments || STORE.payments).find((p) => p.id === paymentMethod) ||
    STORE.payments[0];
  const { subtotal, unpricedCount } = getCartSummary(items);
  const currency = store.currency || STORE.currency;

  const heading = orderCode
    ? `Hello ${store.name}! I just placed order *${orderCode}* on the website:`
    : `Hello ${store.name}! I would like to place an order:`;

  const lines = [
    heading,
    '',
    ...items.map((item, idx) => {
      const priceLabel =
        typeof item.price === 'number'
          ? `${currency} ${(item.price * item.quantity).toLocaleString('en-MW')}`
          : 'Ask for price';
      const detailParts = [];
      if (item.color) detailParts.push(`Colour: ${item.color}`);
      if (item.note) detailParts.push(`Note: ${item.note}`);
      const details = detailParts.length ? ` (${detailParts.join(' · ')})` : '';
      return `${idx + 1}. ${item.quantity} x ${item.name}${details} — ${priceLabel}`;
    }),
    '',
  ];

  if (subtotal > 0 && unpricedCount === 0) {
    lines.push(`*Estimated Total:* ${currency} ${subtotal.toLocaleString('en-MW')}`);
  } else if (subtotal > 0 && unpricedCount > 0) {
    lines.push(
      `*Subtotal (priced items):* ${currency} ${subtotal.toLocaleString('en-MW')} + please confirm quote for ${unpricedCount} custom item(s)`
    );
  } else {
    lines.push('*Total:* Please confirm price quote');
  }

  lines.push(
    '',
    `*Name:* ${customerName}`,
    `*Contact:* ${contact}`,
    `*Payment Method:* ${payment.label} (${payment.number})`,
    `*Delivery Location:* ${deliveryLocation}`
  );

  if (orderNotes && orderNotes.trim()) {
    lines.push(`*Extra Notes:* ${orderNotes.trim()}`);
  }

  lines.push('', 'Thank you! Please confirm availability and payment details.');

  return lines.join('\n');
}
