export type UserRole = "owner" | "staff";

export type OrderStatus =
  | "MENUNGGU"
  | "DIPROSES"
  | "DIANTAR"
  | "SELESAI"
  | "DIBATALKAN";

export type PaymentMethod = "QRIS" | "KASIR";

export type PaymentStatus = "BELUM_LUNAS" | "LUNAS";

export type AIGrade = "A" | "B" | "C" | "D";

export type ApiErrorType =
  | "VALIDATION_ERROR"
  | "BUSINESS_ERROR"
  | "INTERNAL_SERVER_ERROR"
  | "NETWORK_ERROR";

export interface HealthResponse {
  status: string;
  database: string;
  database_name: string;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  created_at?: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_in_hours: number;
  user: User;
}

export interface Category {
  id: number;
  name: string;
  description: string | null;
  created_at: string;
}

export interface Menu {
  id: number;
  category_id: number;
  category_name: string;
  name: string;
  price: string | number;
  stock: number;
  is_available: boolean;
  image_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: number;
  menu_id: number;
  menu_name: string;
  quantity: number;
  unit_price: string | number;
  subtotal: string | number;
  notes: string | null;
}

export interface Order {
  id: number;
  order_uuid: string;
  customer_name: string;
  table_number: string;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  is_fallback: boolean;
  total_amount: string | number;
  items: OrderItem[];
  created_at: string;
  updated_at: string;
}

export interface PaymentInfo {
  provider: string;
  success: boolean;
  attempts: number;
  reference_id: string | null;
  qr_string: string | null;
  expires_at: string | null;
  fallback_triggered: boolean;
  fallback_method: string | null;
  message: string;
}

export interface OrderCreateResponse {
  order: Order;
  payment_info: PaymentInfo | null;
}

export interface Review {
  id: number;
  order_id: number;
  order_uuid: string;
  customer_name: string;
  table_number: string;
  rating: number;
  comment: string | null;
  ai_grade: AIGrade;
  ai_score: string | number;
  ai_notes: string | null;
  created_at: string;
}

export interface ReviewSummary {
  total_reviews: number;
  average_rating: number;
  average_ai_score: number;
  grade_distribution: Record<string, number>;
}

export interface StockUpdatedEvent {
  menu_id: number;
  stock: number;
  is_available: boolean;
}

export interface CreateOrderItemPayload {
  menu_id: number;
  quantity: number;
  notes?: string | null;
}

export interface CreateOrderPayload {
  customer_name: string;
  table_number: string;
  payment_method: PaymentMethod;
  items: CreateOrderItemPayload[];
  simulate_qris_failures?: number;
  simulate_qris_outage?: boolean;
}

export interface CreateReviewPayload {
  order_uuid: string;
  rating: number;
  comment?: string | null;
}

export interface CategoryPayload {
  name: string;
  description?: string | null;
}

export interface MenuCreatePayload {
  category_id: number;
  name: string;
  price: number;
  stock: number;
  is_available: boolean;
  image_url?: string | null;
}

export interface MenuUpdatePayload {
  category_id?: number;
  name?: string;
  price?: number;
  stock?: number;
  is_available?: boolean;
  image_url?: string | null;
}

export interface MenuStockPayload {
  stock?: number;
  is_available?: boolean;
}

export interface UserCreatePayload {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface UserUpdatePayload {
  name?: string;
  email?: string;
  password?: string;
  role?: UserRole;
}

export interface MessageResponse {
  success: boolean;
  message: string;
}