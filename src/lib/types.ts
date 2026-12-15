// Row types mirroring supabase/migrations (kept by hand to avoid a codegen step;
// regenerate with `supabase gen types typescript` if you prefer).

export type Category = 'men' | 'women' | 'shoes' | 'accessories';
export type FulfillmentType = 'delivery' | 'pickup' | 'reserve_try_on';
export type PaymentStatus = 'pending' | 'partial' | 'paid' | 'failed' | 'refunded';
export type OrderStatus =
  | 'pending_payment'
  | 'confirmed'
  | 'ready_for_pickup'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled'
  | 'expired';
export type MpesaTxnStatus = 'initiated' | 'success' | 'failed' | 'cancelled' | 'timeout';

export interface Product {
  id: string;
  name: string;
  description: string;
  fabric_details: string;
  price_kes: number;
  compare_at_price_kes: number | null;
  category: Category;
  model_fit_note: string;
  images: string[];
  is_active: boolean;
  is_featured: boolean;
  created_at: string;
}

export interface Variant {
  id: string;
  product_id: string;
  size: string;
  color: string;
  stock_quantity: number;
  sku: string | null;
}

export interface ProductWithVariants extends Product {
  product_variants: Variant[];
}

export interface Bundle {
  id: string;
  title: string;
  description: string;
  cover_image: string | null;
  product_ids: string[];
  discount_percentage: number;
  is_active: boolean;
}

export interface DeliveryZone {
  id: string;
  name: string;
  region: string;
  fee_kes: number;
  eta: string;
  is_active: boolean;
  sort_order: number;
}

export interface StoreSettings {
  store_name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  google_maps_url: string | null;
  opening_hours: string;
  support_phone: string | null;
  whatsapp_number: string | null;
  reservation_hours: number;
  reservation_deposit_type: 'none' | 'fixed' | 'percent';
  reservation_deposit_value: number;
  unpaid_order_ttl_minutes: number;
  low_stock_threshold: number;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string;
  customer_name: string;
  customer_phone: string;
  fulfillment_type: FulfillmentType;
  delivery_zone: string | null;
  delivery_address: string | null;
  delivery_notes: string | null;
  subtotal_kes: number;
  discount_kes: number;
  delivery_fee_kes: number;
  total_amount_kes: number;
  amount_due_online_kes: number;
  amount_paid_kes: number;
  payment_status: PaymentStatus;
  mpesa_receipt_number: string | null;
  pickup_qr_code: string | null;
  pickup_pin: string | null;
  order_status: OrderStatus;
  reservation_expires_at: string | null;
  stock_issue: boolean;
  paid_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_variant_id: string;
  quantity: number;
  unit_price_kes: number;
  product_name: string;
  size: string;
  color: string;
  image_url: string | null;
  bundle_id: string | null;
}

export interface OrderHistory {
  id: number;
  status: OrderStatus;
  note: string | null;
  created_at: string;
}

export interface MpesaTxn {
  id: string;
  order_id: string;
  purpose: 'full' | 'deposit' | 'balance';
  amount_kes: number;
  status: MpesaTxnStatus;
  result_code: number | null;
  result_desc: string | null;
  mpesa_receipt_number: string | null;
  transaction_date: string | null;
  checkout_request_id: string | null;
  created_at: string;
}

export interface Quote {
  subtotal_kes: number;
  discount_kes: number;
  delivery_fee_kes: number;
  total_amount_kes: number;
  amount_due_online_kes: number;
}

export const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;
export const CATEGORIES: { value: Category; label: string }[] = [
  { value: 'men', label: 'Men' },
  { value: 'women', label: 'Women' },
  { value: 'shoes', label: 'Shoes' },
  { value: 'accessories', label: 'Accessories' },
];

/** Columns of mpesa_transactions customers may read (raw payload is admin/service only). */
export const MPESA_TXN_COLUMNS =
  'id, order_id, purpose, amount_kes, status, result_code, result_desc, mpesa_receipt_number, transaction_date, checkout_request_id, created_at';
