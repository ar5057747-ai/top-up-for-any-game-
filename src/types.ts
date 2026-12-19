export type UserRole = 'customer' | 'owner';

export type OrderStatus =
  | 'pending'
  | 'payment_pending'
  | 'paid'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'refunded';

export type PaymentStatus = 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';

export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  created_at: string;
}

export interface SavedPlayerId {
  id: number;
  user_id: number;
  game_id: number;
  game_name: string;
  game_slug: string;
  label: string;
  player_id: string;
  server_zone: string | null;
  created_at: string;
}

export interface Game {
  id: number;
  slug: string;
  name: string;
  short_name: string;
  category: string;
  currency_name: string;
  publisher_note: string;
  description: string;
  banner_url: string;
  logo_url: string;
  accent_color: string;
  player_id_label: string;
  player_id_hint: string;
  requires_server_id: number;
  server_id_label: string | null;
  is_featured: number;
  is_active: number;
  sort_order: number;
  product_count?: number;
  min_price_inr?: number;
  products?: Product[];
}

export interface Product {
  id: number;
  game_id: number;
  game_name?: string;
  game_slug?: string;
  currency_name?: string;
  name: string;
  currency_amount: number;
  bonus_amount: number;
  price_inr: number;
  original_price_inr: number | null;
  discount_percent: number;
  is_popular: number;
  is_custom: number;
  is_active: number;
  sort_order: number;
}

export interface Discount {
  id: number;
  code: string;
  description: string;
  discount_type: 'percent' | 'flat';
  discount_value: number;
  min_order_inr: number;
  max_discount_inr: number | null;
  game_id: number | null;
  game_name?: string | null;
  usage_limit: number | null;
  used_count: number;
  is_active: number;
  expires_at: string | null;
  created_at: string;
}

export interface PaymentRecord {
  id: number;
  order_id: number;
  gateway: string;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  method: string | null;
  amount_inr: number;
  currency: string;
  status: PaymentStatus;
  verified_via: string | null;
  refund_id: string | null;
  refund_amount_inr: number | null;
  refund_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: number;
  order_number: string;
  user_id: number | null;
  game_id: number;
  product_id: number;
  game_name: string;
  game_slug?: string;
  product_name: string;
  currency_amount: number;
  player_id: string;
  server_zone: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  subtotal_inr: number;
  discount_code: string | null;
  discount_amount_inr: number;
  total_inr: number;
  status: OrderStatus;
  fulfillment_mode: string;
  fulfillment_note: string | null;
  created_at: string;
  updated_at: string;
  payment?: PaymentRecord | null;
}

export interface PublicRecentOrder {
  order_number: string;
  game_name: string;
  product_name: string;
  total_inr: number;
  status: OrderStatus;
  masked_player_id: string;
  created_at: string;
}

export interface SupportTicket {
  id: number;
  ticket_number: string;
  user_id: number | null;
  order_number: string | null;
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  status: TicketStatus;
  admin_reply: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerReview {
  id: number;
  author_name: string;
  role_tag: string;
  game_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface PublicSettings {
  store_name: string;
  whatsapp_number: string;
  whatsapp_message: string;
  support_email: string;
  fulfillment_notice: string;
  announcement_text: string;
  enabled_payment_methods: string[];
  razorpay_configured: boolean;
  razorpay_mode: 'live' | 'test' | 'unconfigured';
  webhook_configured: boolean;
  owner_claimed: boolean;
}

export interface OwnerAnalytics {
  total_revenue_inr: number;
  paid_revenue_inr: number;
  refunded_amount_inr: number;
  total_orders: number;
  completed_orders: number;
  pending_fulfillment_orders: number;
  total_users: number;
  open_tickets: number;
  orders_by_status: Array<{ status: OrderStatus; count: number; total_inr: number }>;
  revenue_by_game: Array<{ game_name: string; orders: number; revenue_inr: number }>;
  daily_revenue: Array<{ date: string; revenue_inr: number; orders: number }>;
}
