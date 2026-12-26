export const STORE = {
  name: 'Margie Crochets',
  tagline: 'Handmade with Love by Margie',
  location: 'Malawi',
  currency: 'MK',
  // WhatsApp number in international format without + or spaces
  whatsappNumber: '265888864266',
  displayPhone: '+265 88 886 4266',
  logo: './images/IMG-20261216-WA0050.jpg',
  announcement:
    'Handmade to order in Malawi · Custom colours & sizes welcome · Pay via Airtel Money or TNM Mpamba',
  payments: [
    {
      id: 'airtel',
      label: 'Airtel Money',
      number: '0888864266',
      hint: 'Fastest for Airtel users',
    },
    {
      id: 'tnm',
      label: 'TNM Mpamba',
      number: '0998364366',
      hint: 'Fastest for TNM users',
    },
  ],
  heroImages: [
    {
      src: './images/IMG-20261216-WA0056.jpg',
      alt: 'Cream ruffle cat-ear crochet hat',
    },
    {
      src: './images/IMG-20261216-WA0051.jpg',
      alt: 'Black and white striped star beanie',
    },
    {
      src: './images/IMG-20261216-WA0060.jpg',
      alt: 'Pink and black ruffle cat-ear hat',
    },
  ],
  steps: [
    {
      number: '01',
      title: 'Pick your pieces',
      text: 'Choose your favourite hats, beanies, skirts, or bags and note your colour and size.',
    },
    {
      number: '02',
      title: 'Add payment & location',
      text: 'Select Airtel Money or TNM Mpamba and drop your delivery area or landmark.',
    },
    {
      number: '03',
      title: 'Send on WhatsApp',
      text: 'Your order opens ready-made in WhatsApp so we can confirm pricing, payment, and delivery.',
    },
  ],
  faqs: [
    {
      question: 'How do I place an order?',
      answer:
        'Add one or more items to your bag with your preferred colour and size, click Proceed to Checkout, choose your payment method and delivery area, then tap Send Order on WhatsApp. No account is needed!',
    },
    {
      question: 'Why do some items say "Ask for price"?',
      answer:
        'Prices can vary slightly depending on size, length, yarn choice, and custom details like ruffles, bows, or safety pins. Send your order on WhatsApp and Margie will confirm the exact price before you pay.',
    },
    {
      question: 'Can I request custom colours or a design from a photo?',
      answer:
        'Yes! Most pieces are handmade to order, so you can pick custom colour combinations or message us directly on WhatsApp with an inspiration photo.',
    },
    {
      question: 'How do payment and verification work?',
      answer:
        'After confirming your order total on WhatsApp, send payment via Airtel Money (0888864266) or TNM Mpamba (0998364366) and share your confirmation message or phone number so we can verify it quickly.',
    },
    {
      question: 'How do you handle delivery?',
      answer:
        'Include your area, town, or nearby landmark in the checkout form using the Google Maps search. We will confirm pickup or delivery arrangements and any courier fee on WhatsApp.',
    },
    {
      question: 'How should I care for handmade crochet pieces?',
      answer:
        'Hand wash gently in cool water with mild soap, press out excess water without wringing, and lay flat to dry so your crochet keeps its shape and texture.',
    },
  ],
};
