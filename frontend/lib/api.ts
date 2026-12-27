import type {
  CartEditPayload,
  CartView,
  GeneratedToken,
  LocalitiesMap,
  Menu,
  OrderView,
  PersonalTokenInfo,
  Placement,
  PlaceSuggestion,
  Preview,
  Profile,
  RestaurantFilters,
  Restrictions,
  Results,
} from "./types";

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  accountId?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (accountId) {
    headers.set("X-Twiggy-User", accountId);
  }
  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });
  if (!response.ok) {
    let code = `HTTP_${response.status}`;
    try {
      const data = (await response.json()) as { detail?: unknown; error?: unknown };
      if (typeof data.detail === "string") {
        code = data.detail;
      } else if (typeof data.error === "string") {
        code = data.error;
      }
    } catch {
      // Keep fallback status code.
    }
    throw new ApiError(code, response.status);
  }
  return (await response.json()) as T;
}

export function fetchLocalities(): Promise<LocalitiesMap> {
  return request<LocalitiesMap>("/localities");
}

export function fetchProfile(accountId: string): Promise<Profile> {
  return request<Profile>("/profile", {}, accountId);
}

export function patchProfile(
  accountId: string,
  patch: Partial<Profile>,
  sessionToken?: string | null
): Promise<Profile> {
  const qs = sessionToken
    ? `?session_token=${encodeURIComponent(sessionToken)}`
    : "";
  return request<Profile>(
    `/profile${qs}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    },
    accountId
  );
}

export function autocompletePlaces(
  accountId: string,
  body: { city: string; query: string; session_token: string }
): Promise<PlaceSuggestion[]> {
  return request<PlaceSuggestion[]>(
    "/locations/autocomplete",
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    accountId
  );
}

export function fetchRestaurants(
  accountId: string,
  filters: RestaurantFilters
): Promise<Results> {
  const params = new URLSearchParams();
  if (filters.query) params.set("query", filters.query);
  if (filters.cuisine) params.set("cuisine", filters.cuisine);
  if (filters.diet) params.set("diet", filters.diet);
  if (filters.allergens?.length) {
    for (const allergen of filters.allergens) {
      params.append("allergens", allergen);
    }
  }
  if (filters.max_price) params.set("max_price", String(filters.max_price));
  if (filters.max_total) params.set("max_total", String(filters.max_total));
  if (filters.max_eta) params.set("max_eta", String(filters.max_eta));
  if (filters.min_rating && filters.min_rating > 0) {
    params.set("min_rating", String(filters.min_rating));
  }
  if (filters.min_spice && filters.min_spice > 1) {
    params.set("min_spice", String(filters.min_spice));
  }
  if (filters.max_spice && filters.max_spice < 5) {
    params.set("max_spice", String(filters.max_spice));
  }
  if (filters.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  return request<Results>(`/restaurants${qs ? `?${qs}` : ""}`, {}, accountId);
}

export function fetchMenu(accountId: string, restaurantId: string): Promise<Menu> {
  return request<Menu>(`/restaurants/${encodeURIComponent(restaurantId)}/menu`, {}, accountId);
}

export function fetchCart(accountId: string): Promise<CartView> {
  return request<CartView>("/cart", {}, accountId);
}

export function editCartItem(
  accountId: string,
  body: CartEditPayload
): Promise<CartView> {
  return request<CartView>(
    "/cart/items",
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    accountId
  );
}

export function updateCartQuantity(
  accountId: string,
  dishId: string,
  quantity: number
): Promise<CartView> {
  return request<CartView>(
    `/cart/items/${encodeURIComponent(dishId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    },
    accountId
  );
}

export function removeCartItem(
  accountId: string,
  dishId: string
): Promise<CartView> {
  return request<CartView>(
    `/cart/items/${encodeURIComponent(dishId)}`,
    { method: "DELETE" },
    accountId
  );
}

export function clearCartApi(accountId: string): Promise<CartView> {
  return request<CartView>("/cart", { method: "DELETE" }, accountId);
}

export function previewOrderApi(
  accountId: string,
  constraints?: Partial<Restrictions>
): Promise<Preview> {
  return request<Preview>(
    "/orders/preview",
    {
      method: "POST",
      body: JSON.stringify(constraints ?? {}),
    },
    accountId
  );
}

export function placeOrderApi(
  accountId: string,
  confirmationId: string
): Promise<Placement> {
  return request<Placement>(
    "/orders",
    {
      method: "POST",
      body: JSON.stringify({ confirmation_id: confirmationId }),
    },
    accountId
  );
}

export function fetchOrders(accountId: string): Promise<OrderView[]> {
  return request<OrderView[]>("/orders", {}, accountId);
}

export function fetchOrder(accountId: string, orderId: string): Promise<OrderView> {
  return request<OrderView>(`/orders/${encodeURIComponent(orderId)}`, {}, accountId);
}

export function cancelOrderApi(
  accountId: string,
  orderId: string
): Promise<OrderView> {
  return request<OrderView>(
    `/orders/${encodeURIComponent(orderId)}/cancel`,
    { method: "POST" },
    accountId
  );
}

export function listTokens(accountId: string): Promise<PersonalTokenInfo[]> {
  return request<PersonalTokenInfo[]>("/tokens", {}, accountId);
}

export function generateToken(accountId: string): Promise<GeneratedToken> {
  return request<GeneratedToken>("/tokens", { method: "POST" }, accountId);
}

export function revokeToken(
  accountId: string,
  tokenId: string
): Promise<{ revoked: boolean }> {
  return request<{ revoked: boolean }>(
    `/tokens/${encodeURIComponent(tokenId)}`,
    { method: "DELETE" },
    accountId
  );
}
