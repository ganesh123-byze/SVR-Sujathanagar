// Mirrors backend/app/schemas.py. All money values are integer paise.

export interface User {
  id: number
  email: string
  phone: string | null
  full_name: string
  role: 'customer' | 'admin'
}

export interface Category {
  id: number
  parent_id: number | null
  name: string
  slug: string
  description: string
  image_url: string | null
  is_active: boolean
  sort_order: number
  meta_title?: string | null
  meta_description?: string | null
}

export interface ProductCard {
  id: number
  name: string
  slug: string
  image_url: string | null
  image_alt: string
  price: number
  regular_price: number
  discount_percent: number
  in_stock: boolean
  has_variants: boolean
  category_slug: string | null
  rating_avg?: number | null
  rating_count?: number
}

export interface Paginated<T> {
  items: T[]
  total: number
  page: number
  page_size: number
  pages: number
}

export interface ProductImage {
  id: number
  url: string
  alt_text: string
  sort_order: number
}

export interface PublicVariant {
  id: number
  sku: string
  label: string
  options: Record<string, string>
  regular_price: number
  sale_price: number | null
  price: number
  in_stock: boolean
  stock_left: number | null
}

export interface ProductDetail {
  id: number
  name: string
  slug: string
  description: string
  category: Category | null
  breadcrumbs: Category[]
  images: ProductImage[]
  variants: PublicVariant[]
  meta_title: string | null
  meta_description: string | null
  related: ProductCard[]
  rating_avg?: number | null
  rating_count?: number
}

export interface Banner {
  id: number
  title: string
  subtitle: string
  image_url: string | null
  link_url: string
  button_text: string
  is_active: boolean
  sort_order: number
}

export interface PublicSettings {
  delivery_fee: number
  free_delivery_threshold: number
  guest_checkout: boolean
  cod_enabled: boolean
  store_name: string
  store_tagline: string
  store_phone: string
  store_whatsapp: string
  store_email: string
  store_address: string
  store_hours: string
  announcement: string
  instagram_url: string
  facebook_url: string
  youtube_url: string
  ga_measurement_id: string
}

export interface Address {
  id: number
  customer_name: string
  phone: string
  address_line1: string
  address_line2: string
  landmark: string
  city: string
  state: string
  pincode: string
  is_default: boolean
}

export interface Serviceability {
  pincode: string
  valid_format: boolean
  serviceable: boolean
  message: string
  area: string
  min_days: number | null
  max_days: number | null
  cod_available: boolean
}

export interface CartLine {
  variant_id: number
  product_id: number
  product_name: string
  product_slug: string
  variant_label: string
  sku: string
  image_url: string | null
  unit_price: number
  regular_price: number
  quantity: number
  line_total: number
  available: boolean
  max_quantity: number
  issue: string | null
}

export interface Cart {
  lines: CartLine[]
  item_count: number
  subtotal: number
  discount: number
  delivery_fee: number
  free_delivery: boolean
  free_delivery_threshold: number
  amount_to_free_delivery: number
  total: number
  coupon_code: string | null
  coupon_error: string | null
  issues: string[]
  can_checkout: boolean
  pincode: string | null
}

export interface PaymentInit {
  provider: 'razorpay' | 'fake'
  key_id: string | null
  provider_order_id: string | null
  amount: number
  currency: string
  name: string
  prefill: { name: string; email: string; contact: string }
}

export interface CheckoutResult {
  order_number: string
  access_token: string
  status: string
  payment: PaymentInit | null
}

export interface OrderItem {
  product_id: number | null
  product_name: string
  variant_label: string
  sku: string
  image_url: string | null
  unit_price: number
  quantity: number
  line_total: number
}

export interface OrderHistory {
  from_status: string | null
  to_status: string
  note: string
  actor: string
  created_at: string
}

export interface Order {
  order_number: string
  status: OrderStatus
  payment_status: string
  payment_method: 'online' | 'cod'
  customer_name: string
  email: string
  phone: string
  address_line1: string
  address_line2: string
  landmark: string
  city: string
  state: string
  pincode: string
  subtotal: number
  discount: number
  delivery_fee: number
  total: number
  coupon_code: string | null
  courier_name: string | null
  tracking_number: string | null
  tracking_url: string | null
  cancellation_requested: boolean
  cancellation_reason: string | null
  customer_note: string
  payment_expires_at: string | null
  created_at: string
  items: OrderItem[]
  history: OrderHistory[]
}

export interface Payment {
  id: number
  provider: string
  provider_order_id: string | null
  provider_payment_id: string | null
  amount: number
  status: string
  refunded_amount: number
  created_at: string
}

export interface AdminOrder extends Order {
  id: number
  user_id: number | null
  payments: Payment[]
  allowed_transitions: OrderStatus[]
  customer_url: string
}

export interface OrderSummary {
  id: number
  order_number: string
  status: OrderStatus
  payment_status: string
  payment_method: string
  customer_name: string
  email: string
  phone: string
  total: number
  item_count: number
  cancellation_requested: boolean
  created_at: string
}

export type OrderStatus =
  | 'pending_payment'
  | 'payment_failed'
  | 'placed'
  | 'confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'return_requested'
  | 'returned'
  | 'refunded'

// ---------------------------------------------------------------- admin
export interface AdminVariant {
  id?: number
  sku: string
  label: string
  options: Record<string, string>
  regular_price: number
  sale_price: number | null
  price?: number
  stock: number
  low_stock_threshold: number
  is_active: boolean
}

export interface AdminProduct {
  id: number
  name: string
  slug: string
  description: string
  category_id: number | null
  is_active: boolean
  is_featured: boolean
  meta_title: string | null
  meta_description: string | null
  created_at: string
  variants: AdminVariant[]
  images: ProductImage[]
}

export interface AdminProductRow {
  id: number
  name: string
  slug: string
  is_active: boolean
  is_featured: boolean
  category: string | null
  image_url: string | null
  price_min: number
  price_max: number
  stock: number
  variant_count: number
  low_stock: boolean
}

export interface AdminCategory extends Category {
  product_count: number
}

export interface Pincode {
  pincode: string
  area: string
  is_active: boolean
  min_days: number | null
  max_days: number | null
  cod_allowed: boolean
  updated_at?: string | null
}

export interface Coupon {
  id: number
  code: string
  description: string
  discount_type: 'percent' | 'fixed'
  value: number
  min_order: number
  max_discount: number | null
  starts_at: string | null
  expires_at: string | null
  usage_limit: number | null
  used_count: number
  is_active: boolean
}

export interface Customer {
  id: number
  full_name: string
  email: string
  phone: string | null
  is_active: boolean
  created_at: string
  order_count: number
  total_spent: number
}

export interface StoreSettings extends PublicSettings {
  default_min_days: number
  default_max_days: number
  cod_max_order: number
}

export interface Dashboard {
  total: { orders: number; sales: number }
  today: { orders: number; sales: number }
  period: { orders: number; sales: number; days: number }
  counts: {
    pending: number
    awaiting_payment: number
    shipped: number
    completed: number
    cancelled: number
    cancellation_requests: number
    low_stock: number
    return_requests: number
    by_status: Record<string, number>
  }
  daily: { date: string; orders: number; sales: number }[]
  low_stock: { variant_id: number; product_id: number; product_name: string; label: string; sku: string; stock: number; threshold: number }[]
  recent_orders: { id: number; order_number: string; customer_name: string; total: number; status: OrderStatus; payment_status: string; created_at: string; item_name: string | null; image_url: string | null; item_count: number }[]
}

export interface Analytics {
  days: number
  insights: Insight[]
  kpis: {
    orders: number; sales: number; aov: number
    sales_change: number | null; orders_change: number | null; aov_change: number | null
    customers: number; new_customers: number; returning_customers: number
    discount_given: number; cancel_return_rate: number
  }
  daily: { date: string; orders: number; sales: number; customers: number }[]
  top_products: { product_id: number | null; name: string; units: number; revenue: number; image_url: string | null }[]
  categories: { name: string; sales: number }[]
  weekday: { label: string; orders: number; sales: number }[]
  hours: { hour: number; orders: number; sales: number }[]
  payment: { label: string; orders: number; sales: number }[]
  cities: { label: string; orders: number; sales: number }[]
  top_customers: { name: string; email: string; orders: number; spent: number }[]
  abandoned: {
    count: number
    value: number
    carts: { customer: string; email: string | null; items: number; value: number; last_active: string }[]
  }
}

export interface ProductStat {
  product_id: number
  name: string
  category: string
  image_url: string | null
  units: number
  revenue: number
  orders: number
  prev_units: number
  units_change: number | null
  stock: number
  avg_price: number
  days_left: number | null
  daily: number[]
}

export interface ProductAnalytics {
  days: number
  dates: string[]
  products: ProductStat[]
  totals: { units: number; revenue: number; unsold: number }
}

export interface Insight {
  tone: 'good' | 'bad' | 'info'
  text: string
  link: string
}

export interface Review {
  id: number
  author_name: string
  rating: number
  title: string
  body: string
  created_at: string
  verified_purchase: boolean
}

export interface ReviewList {
  summary: { avg: number | null; count: number; distribution: Record<string, number> }
  items: Review[]
  total: number
  page: number
  pages: number
  can_review: boolean
  my_review: Review | null
}

export interface FeaturedReview extends Review {
  product_name: string
  product_slug: string
}

export interface AdminReview {
  id: number
  product_id: number
  product_name: string
  author_name: string
  user_email: string | null
  rating: number
  title: string
  body: string
  verified_purchase: boolean
  is_visible: boolean
  created_at: string
}

export interface Subscriber {
  id: number
  email: string
  source: string
  created_at: string
}

export interface PageOf<T> {
  items: T[]
  total: number
  page: number
  pages: number
}
