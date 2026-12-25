export type ModelFormat = 'glb' | 'gltf' | 'stl' | 'procedural';

export type ProceduralSculptureType =
  | 'ganesha'
  | 'buddha'
  | 'lithophane'
  | 'wolf'
  | 'villa'
  | 'car'
  | 'lotus'
  | 'planter'
  | 'trophy'
  | 'keychain';

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

export type EmailStatus = 'pending' | 'sent' | 'unconfigured' | 'failed';

export interface CategoryRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageUrl?: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductRecord {
  id: string;
  name: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  stock: number;
  inStock: boolean;
  featured: boolean;
  bestSeller: boolean;
  newArrival: boolean;
  images: string[];
  modelUrl?: string;
  modelFormat: ModelFormat;
  proceduralType?: ProceduralSculptureType;
  sizes: string[];
  colors: string[];
  materials: string[];
  dimensions?: string;
  weightGrams?: number;
  leadTimeDays?: string;
  isStarterPreview?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  cartKey: string;
  productId: string;
  productName: string;
  imageUrl: string;
  unitPrice: number;
  quantity: number;
  selectedSize: string;
  selectedColor: string;
  selectedMaterial: string;
  customizationNotes: string;
  referenceFileUrl?: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  mobile: string;
  whatsapp?: string;
  address: string;
  city: string;
  state: string;
  pinCode: string;
  orderNotes?: string;
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  itemCount: number;
  status: OrderStatus;
  emailStatus: EmailStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderItemRecord {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  imageUrl?: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  selectedSize?: string;
  selectedColor?: string;
  selectedMaterial?: string;
  customizationNotes?: string;
  referenceFileUrl?: string;
  createdAt?: unknown;
}

export interface InquiryRecord {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subject?: string;
  message: string;
  status: 'New' | 'Replied' | 'Closed';
  createdAt?: unknown;
}

export interface SiteConfig {
  announcementText: string;
  heroHeadline: string;
  heroSubtitle: string;
  businessPhone: string;
  whatsappNumber: string;
  businessEmail: string;
  businessAddress: string;
  mapEmbedUrl?: string;
  instagramUrl?: string;
  youtubeUrl?: string;
  facebookUrl?: string;
  freeShippingThreshold: number;
  flatShippingFee: number;
  currencySymbol: string;
  updatedAt?: unknown;
}

export type PageRoute =
  | 'home'
  | 'collection'
  | 'product'
  | 'customize'
  | 'checkout'
  | 'confirmation'
  | 'about'
  | 'contact'
  | 'admin';

export interface ConfirmedOrderSummary {
  orderNumber: string;
  customerName: string;
  mobile: string;
  totalAmount: number;
  currencySymbol: string;
  emailStatus: EmailStatus;
  itemCount: number;
  city: string;
  items: CartItem[];
}
