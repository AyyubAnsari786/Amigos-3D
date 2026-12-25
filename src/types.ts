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
  | 'New'
  | 'Pending'
  | 'Pending Confirmation'
  | 'Confirmed'
  | 'Processing'
  | 'Ready'
  | 'Shipped'
  | 'Delivered'
  | 'Completed'
  | 'Cancelled';

export type EmailStatus = 'pending' | 'sent' | 'unconfigured' | 'failed';

export type ProductPublishStatus = 'draft' | 'published' | 'archived';

export type StockStatusLabel = 'In Stock' | 'Low Stock' | 'Out of Stock' | 'Unavailable';

export type PrinterStatus = 'Active' | 'Printing' | 'Maintenance' | 'Offline';

export type StorageBucketName =
  | 'product-images'
  | 'product-videos'
  | 'printer-images'
  | 'inventory-media'
  | 'product-assets';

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
  sku?: string;
  categoryId: string;
  categoryName: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  stock: number;
  reservedStock?: number;
  lowStockThreshold?: number;
  inStock: boolean;
  isPublished?: boolean;
  status?: ProductPublishStatus;
  tags?: string[];
  specifications?: Record<string, string>;
  featured: boolean;
  bestSeller: boolean;
  newArrival: boolean;
  images: string[];
  videos?: string[];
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

export interface ProductMediaRecord {
  id: string;
  productId?: string | null;
  bucketId: StorageBucketName;
  objectPath: string;
  publicUrl: string;
  mediaType: 'image' | 'video' | 'model';
  mimeType: string;
  fileName: string;
  fileSize: number;
  isPrimary: boolean;
  sortOrder: number;
  createdAt?: unknown;
}

export interface PrinterRecord {
  id: string;
  name: string;
  model: string;
  serialNumber?: string;
  buildVolume?: string;
  status: PrinterStatus;
  imageUrl?: string;
  lastServiceDate?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryRecord {
  productId: string;
  totalQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  minThreshold: number;
  stockStatus: StockStatusLabel;
  updatedAt?: string;
}

export interface InventoryMovementRecord {
  id: string;
  productId: string;
  productName?: string;
  changeAmount: number;
  previousAvailable: number;
  newAvailable: number;
  movementType:
    | 'restock'
    | 'manual_adjustment'
    | 'order_reserved'
    | 'order_confirmed'
    | 'order_cancelled'
    | 'damage_loss';
  reason: string;
  orderId?: string | null;
  createdAt?: string;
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
  customerEmail?: string;
  mobile: string;
  whatsapp?: string;
  address: string;
  city: string;
  state: string;
  pinCode: string;
  orderNotes?: string;
  internalNotes?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  inventoryDeducted?: boolean;
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  itemCount: number;
  status: OrderStatus;
  emailStatus: EmailStatus;
  emailError?: string;
  emailAttempts?: number;
  emailSentAt?: string;
  resendMessageId?: string;
  customerEmailStatus?: 'skipped' | 'pending' | 'sent' | 'failed' | 'unconfigured';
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
  customerEmail?: string;
  mobile: string;
  totalAmount: number;
  currencySymbol: string;
  emailStatus: EmailStatus;
  customerEmailStatus?: 'skipped' | 'pending' | 'sent' | 'failed' | 'unconfigured';
  itemCount: number;
  city: string;
  items: CartItem[];
}
