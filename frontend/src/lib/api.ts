import type {
  AIGrade,
  ApiErrorType,
  Category,
  CategoryPayload,
  CreateOrderPayload,
  CreateReviewPayload,
  HealthResponse,
  LoginResponse,
  Menu,
  MenuCreatePayload,
  MenuStockPayload,
  MenuUpdatePayload,
  MessageResponse,
  Order,
  OrderCreateResponse,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Review,
  ReviewSummary,
  User,
  UserCreatePayload,
  UserUpdatePayload,
} from "@/types";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "kantinlive_token";
const USER_STORAGE_KEY = "kantinlive_user";

export class ApiError extends Error {
  status: number;
  errorType: ApiErrorType;
  details?: unknown;

  constructor(
    message: string,
    status: number,
    errorType: ApiErrorType,
    details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errorType = errorType;
    this.details = details;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthSession(token: string, user: User): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

export function getStoredUser(): User | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  window.localStorage.removeItem(USER_STORAGE_KEY);
}

interface RequestOptions extends RequestInit {
  auth?: boolean;
}

export interface ApiResult<T> {
  data: T;
  cacheStatus: string | null;
}

function buildQuery(
  params: Record<string, string | number | boolean | undefined | null>
): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      qs.set(key, String(value));
    }
  });
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : "";
}

function parseErrorPayload(
  payload: unknown,
  status: number
): { message: string; errorType: ApiErrorType; details?: unknown } {
  const fallbackType: ApiErrorType =
    status === 422
      ? "VALIDATION_ERROR"
      : status >= 500
      ? "INTERNAL_SERVER_ERROR"
      : "BUSINESS_ERROR";

  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const errorType =
      typeof obj.error_type === "string"
        ? (obj.error_type as ApiErrorType)
        : fallbackType;

    if (typeof obj.message === "string" && obj.message.trim()) {
      return { message: obj.message, errorType, details: obj.details };
    }

    if (typeof obj.detail === "string" && obj.detail.trim()) {
      return { message: obj.detail, errorType, details: obj.details };
    }

    if (Array.isArray(obj.detail) && obj.detail.length > 0) {
      const first = obj.detail[0] as Record<string, unknown>;
      const msg =
        typeof first?.msg === "string"
          ? first.msg
          : "Data yang dikirim tidak valid.";
      return { message: msg, errorType: "VALIDATION_ERROR", details: obj.detail };
    }
  }

  return {
    message: `Permintaan gagal (kode HTTP ${status}).`,
    errorType: fallbackType,
  };
}

export async function apiRequestWithMeta<T>(
  path: string,
  options: RequestOptions = {}
): Promise<ApiResult<T>> {
  const { auth = false, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (rest.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      "Tidak dapat terhubung ke server backend. Pastikan Uvicorn berjalan di port 8000.",
      0,
      "NETWORK_ERROR"
    );
  }

  const cacheStatus = response.headers.get("X-Cache");

  if (response.status === 204) {
    return { data: undefined as T, cacheStatus };
  }

  let body: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!response.ok) {
    const parsed = parseErrorPayload(body, response.status);
    throw new ApiError(
      parsed.message,
      response.status,
      parsed.errorType,
      parsed.details
    );
  }

  return { data: body as T, cacheStatus };
}

async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { data } = await apiRequestWithMeta<T>(path, options);
  return data;
}

export const api = {
  health: () => apiRequest<HealthResponse>("/api/health"),

  // Auth
  login: (email: string, password: string) =>
    apiRequest<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  getMe: () => apiRequest<User>("/api/auth/me", { auth: true }),

  // Users (Owner Only)
  listUsers: () => apiRequest<User[]>("/api/users", { auth: true }),
  createUser: (payload: UserCreatePayload) =>
    apiRequest<User>("/api/users", {
      method: "POST",
      auth: true,
      body: JSON.stringify(payload),
    }),
  updateUser: (userId: number, payload: UserUpdatePayload) =>
    apiRequest<User>(`/api/users/${userId}`, {
      method: "PATCH",
      auth: true,
      body: JSON.stringify(payload),
    }),
  deleteUser: (userId: number) =>
    apiRequest<MessageResponse>(`/api/users/${userId}`, {
      method: "DELETE",
      auth: true,
    }),

  // Categories
  listCategoriesWithMeta: () =>
    apiRequestWithMeta<Category[]>("/api/categories"),
  listCategories: () => apiRequest<Category[]>("/api/categories"),
  createCategory: (payload: CategoryPayload) =>
    apiRequest<Category>("/api/categories", {
      method: "POST",
      auth: true,
      body: JSON.stringify(payload),
    }),
  updateCategory: (categoryId: number, payload: Partial<CategoryPayload>) =>
    apiRequest<Category>(`/api/categories/${categoryId}`, {
      method: "PATCH",
      auth: true,
      body: JSON.stringify(payload),
    }),
  deleteCategory: (categoryId: number) =>
    apiRequest<MessageResponse>(`/api/categories/${categoryId}`, {
      method: "DELETE",
      auth: true,
    }),

  // Menus
  listMenusWithMeta: (filters?: {
    category_id?: number;
    search?: string;
    only_available?: boolean;
  }) =>
    apiRequestWithMeta<Menu[]>(
      `/api/menus${buildQuery({
        category_id: filters?.category_id,
        search: filters?.search,
        only_available: filters?.only_available ? "true" : undefined,
      })}`
    ),
  listMenus: (filters?: {
    category_id?: number;
    search?: string;
    only_available?: boolean;
  }) =>
    apiRequest<Menu[]>(
      `/api/menus${buildQuery({
        category_id: filters?.category_id,
        search: filters?.search,
        only_available: filters?.only_available ? "true" : undefined,
      })}`
    ),
  createMenu: (payload: MenuCreatePayload) =>
    apiRequest<Menu>("/api/menus", {
      method: "POST",
      auth: true,
      body: JSON.stringify(payload),
    }),
  updateMenu: (menuId: number, payload: MenuUpdatePayload) =>
    apiRequest<Menu>(`/api/menus/${menuId}`, {
      method: "PATCH",
      auth: true,
      body: JSON.stringify(payload),
    }),
  updateMenuStock: (menuId: number, payload: MenuStockPayload) =>
    apiRequest<Menu>(`/api/menus/${menuId}/stock`, {
      method: "PATCH",
      auth: true,
      body: JSON.stringify(payload),
    }),
  deleteMenu: (menuId: number) =>
    apiRequest<MessageResponse>(`/api/menus/${menuId}`, {
      method: "DELETE",
      auth: true,
    }),

  // Orders
  createOrder: (payload: CreateOrderPayload) =>
    apiRequest<OrderCreateResponse>("/api/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  trackOrder: (orderUuid: string) =>
    apiRequest<Order>(`/api/orders/track/${encodeURIComponent(orderUuid)}`),
  cancelOrderByUuid: (orderUuid: string) =>
    apiRequest<Order>(
      `/api/orders/track/${encodeURIComponent(orderUuid)}/cancel`,
      { method: "POST" }
    ),
  confirmQrisPayment: (orderUuid: string, referenceId?: string) =>
    apiRequest<Order>(
      `/api/orders/track/${encodeURIComponent(orderUuid)}/pay-qris`,
      {
        method: "POST",
        body: JSON.stringify(referenceId ? { reference_id: referenceId } : {}),
      }
    ),
  listOrders: (filters?: {
    status?: OrderStatus;
    payment_status?: PaymentStatus;
    payment_method?: PaymentMethod;
    limit?: number;
  }) =>
    apiRequest<Order[]>(
      `/api/orders${buildQuery({
        status: filters?.status,
        payment_status: filters?.payment_status,
        payment_method: filters?.payment_method,
        limit: filters?.limit ?? 100,
      })}`,
      { auth: true }
    ),
  updateOrderStatus: (orderId: number, status: OrderStatus) =>
    apiRequest<Order>(`/api/orders/${orderId}/status`, {
      method: "PATCH",
      auth: true,
      body: JSON.stringify({ status }),
    }),
  updateOrderPayment: (orderId: number, payment_status: PaymentStatus) =>
    apiRequest<Order>(`/api/orders/${orderId}/payment`, {
      method: "PATCH",
      auth: true,
      body: JSON.stringify({ payment_status }),
    }),

  // Reviews
  createReview: (payload: CreateReviewPayload) =>
    apiRequest<Review>("/api/reviews", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listReviews: (filters?: { ai_grade?: AIGrade; limit?: number }) =>
    apiRequest<Review[]>(
      `/api/reviews${buildQuery({
        ai_grade: filters?.ai_grade,
        limit: filters?.limit ?? 50,
      })}`
    ),
  getReviewSummary: () => apiRequest<ReviewSummary>("/api/reviews/summary"),
  getReviewByOrder: (orderUuid: string) =>
    apiRequest<Review>(`/api/reviews/order/${encodeURIComponent(orderUuid)}`),
};