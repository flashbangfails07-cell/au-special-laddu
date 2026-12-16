import type {PolicyKey, Product, Review, StoreSettings} from '../types';

export const BRAND_IMAGES = {
  logo: '/assets/aistudio/image_182daf8a.png',
  hero: '/assets/aistudio/image_c53c5f0a.png',
  badeLaddu: '/assets/aistudio/image_8f6c797d.png',
  chhoteLaddu: '/assets/aistudio/image_7c595723.png',
  aboutCraft: '/assets/aistudio/image_c53c5f0a.png',
};

export const DEFAULT_PRODUCTS: Product[] = [
  {
    id: 'bade-murmura-laddu-12',
    name: 'AU Special Bade Murmura Laddu',
    subtitle: '12 Pieces per Packet',
    description:
      'AU Special Bade Murmura Laddu (12 Pieces per packet — ₹159) handcrafted with slow-roasted crispy puffed rice and pure organic sugarcane jaggery. 100% pure, homemade, zero preservatives, and moisture-lock packed for pan-India delivery.',
    price: 159,
    compareAtPrice: 199,
    piecesPerPack: 12,
    weightGrams: 360,
    stock: 85,
    imageUrl: BRAND_IMAGES.badeLaddu,
    category: 'Bade Laddu',
    badge: 'Best Seller',
    featured: true,
    active: true,
    sortOrder: 1,
  },
  {
    id: 'chhote-murmura-laddu-30',
    name: 'AU Special Chhote Murmura Laddu',
    subtitle: '30 Pieces per Packet',
    description:
      'AU Special Chhote Murmura Laddu (30 Pieces per packet — ₹99) handcrafted with crisp golden murmura and pure jaggery. Small bites, big happiness — homemade, zero preservatives, ideal for kids, tea-time snacking, and festive gifting.',
    price: 99,
    compareAtPrice: 129,
    piecesPerPack: 30,
    weightGrams: 300,
    stock: 110,
    imageUrl: BRAND_IMAGES.chhoteLaddu,
    category: 'Chhote Laddu',
    badge: 'Family Pack',
    featured: true,
    active: true,
    sortOrder: 2,
  },
];

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  codEnabled: true,
  onlineGatewayEnabled: true,
  upiId: 'auspecial@okaxis',
  whatsappNumber: '919876543210',
  freeShippingThreshold: 499,
  shippingFee: 49,
  storePhone: '+91 98765 43210',
  storeEmail: 'orders@auspecial.in',
  storeAddress: 'Plot 14, Mithai Craft Market, Civil Lines, Jaipur, Rajasthan 302006',
};

export const DEFAULT_REVIEWS: Review[] = [
  {
    id: 'rev-1',
    userId: 'curated',
    authorName: 'Ananya Deshmukh',
    city: 'Pune, Maharashtra',
    rating: 5,
    productName: 'Bade Murmura Laddu (12 pcs)',
    comment:
      'Every laddu stayed crisp even after a 3-day transit to Pune. You can taste pure sugarcane jaggery with zero refined sugar aftertaste.',
  },
  {
    id: 'rev-2',
    userId: 'curated',
    authorName: 'Rajeshwari Iyer',
    city: 'Bengaluru, Karnataka',
    rating: 5,
    productName: 'Chhote Murmura Laddu (30 pcs)',
    comment:
      'Ordered 4 packets for our family Makar Sankranti celebration. The bite-sized 30-piece pack is ideal for children and evening chai.',
  },
  {
    id: 'rev-3',
    userId: 'curated',
    authorName: 'Vikramjit Singh Gill',
    city: 'Chandigarh',
    rating: 5,
    productName: 'Bade Murmura Laddu (12 pcs)',
    comment:
      'Moisture-lock packaging kept the puffed rice crunchy for two weeks. Easily the cleanest, lightest murmura laddu we have bought online.',
  },
];

export const POLICY_CONTENT: Record<
  PolicyKey,
  {title: string; updatedAt: string; sections: {heading: string; body: string}[]}
> = {
  privacy: {
    title: 'Privacy Policy',
    updatedAt: 'December 2026',
    sections: [
      {
        heading: 'Information We Collect',
        body: 'When you place an order or sign in to AU Special Murmura Laddu, we collect your name, email address, mobile number, and delivery address solely to process, pack, and deliver your sweets across India.',
      },
      {
        heading: 'Data Security & Isolation',
        body: 'Your account profile and delivery records are strictly protected using verified authentication and database access controls. We never sell, rent, or share customer phone numbers or addresses with third-party marketers.',
      },
      {
        heading: 'Payment Privacy',
        body: 'UPI, Google Pay, PhonePe, Paytm, and Online Gateway transactions are processed via encrypted payment references. We do not store card numbers or UPI PINs on our servers.',
      },
    ],
  },
  terms: {
    title: 'Terms and Conditions',
    updatedAt: 'December 2026',
    sections: [
      {
        heading: 'Fresh Batch Preparation',
        body: 'All AU Special Murmura Laddu packets are prepared in small hygienic batches using organic jaggery and roasted puffed rice. Natural colour variations between batches reflect authentic jaggery harvesting.',
      },
      {
        heading: 'Pricing & Availability',
        body: 'Product prices are listed in Indian Rupees (INR) inclusive of applicable taxes. Bulk festive orders are subject to daily batch stock availability.',
      },
      {
        heading: 'Order Cancellations',
        body: 'Orders in Pending status can be cancelled directly from your Order History before dispatch. Once packed and handed over to our courier partner, orders cannot be cancelled.',
      },
    ],
  },
  shipping: {
    title: 'Shipping Policy',
    updatedAt: 'December 2026',
    sections: [
      {
        heading: 'Dispatch Timeline',
        body: 'Orders placed before 2:00 PM IST are freshly packed in moisture-sealed food-grade pouches and dispatched the same working day. Orders placed later ship the next morning.',
      },
      {
        heading: 'Pan-India Delivery',
        body: 'Metro cities receive orders within 2–4 business days; other Indian PIN codes receive orders within 4–6 business days via trusted express air and surface couriers.',
      },
      {
        heading: 'Free Shipping Threshold',
        body: 'Orders meeting the free shipping threshold qualify for zero delivery charges. Standard flat shipping applies below the threshold.',
      },
    ],
  },
  refund: {
    title: 'Return and Refund Policy',
    updatedAt: 'December 2026',
    sections: [
      {
        heading: 'Perishable Food Quality Guarantee',
        body: 'Because Murmura Laddus are artisanal perishable food items, opened packets cannot be returned. However, your satisfaction is guaranteed.',
      },
      {
        heading: 'Damaged or Incorrect Parcels',
        body: 'If a parcel arrives crushed, damp, or with an incorrect item, share a photo within 48 hours of delivery via email or phone. We will immediately dispatch a free replacement or issue a 100% refund.',
      },
      {
        heading: 'Refund Timeline',
        body: 'Approved refunds for UPI and Online Gateway orders are credited back to the original payment method within 3–5 business days.',
      },
    ],
  },
};
