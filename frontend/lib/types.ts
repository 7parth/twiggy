export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";

export type City =
  | "Bengaluru"
  | "Chennai"
  | "Delhi"
  | "Hyderabad"
  | "Mumbai"
  | "Pune";

export type Allergen =
  | "peanut"
  | "tree_nut"
  | "dairy"
  | "egg"
  | "gluten"
  | "shellfish"
  | "soy";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export type CartOperation =
  | "add"
  | "set"
  | "remove"
  | "replace"
  | "replace_restaurant";

export type ReplyKind =
  | "message"
  | "clarify"
  | "preview"
  | "placed"
  | "cancelled"
  | "blocked"
  | "tracked"
  | "cart"
  | "suggestion"
  | "unavailable";

export type McpToolName =
  | "search_restaurants"
  | "get_menu"
  | "add_to_cart"
  | "view_cart"
  | "preview_order"
  | "place_order"
  | "track_order"
  | "cancel_order";

export interface Profile {
  diet: Diet;
  allergens: Allergen[];
  city: City;
  budget: number;
  locality: string;
  address: string;
  place_id: string | null;
}

export interface Restrictions {
  diet?: Diet | null;
  allergens: Allergen[];
  max_total?: number | null;
  max_eta?: number | null;
}

export interface DishInfo {
  id: string;
  name: string;
  price: number;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  rating: number;
  allergens: Allergen[];
  prep_minutes: number;
  eta_minutes: number;
}

export interface Menu {
  id: string;
  name: string;
  cuisine: string;
  city: City;
  is_open: boolean;
  rating: number;
  dishes: DishInfo[];
}

export interface Results {
  restaurants: Menu[];
}

export interface Line {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
}

export interface CartView {
  version: number;
  restaurant_id: string | null;
  items: Line[];
  total: number;
  eta_minutes: number;
  over_budget: boolean;
  constraints: Restrictions;
}

export interface Preview {
  cart: CartView;
  confirmation_id: string;
  expires_at: string;
  needs_second_confirmation: boolean;
  city: City;
  locality: string;
}

export interface OrderTimelineEvent {
  status: OrderStatus;
  at: string;
}

export interface OrderView {
  order_id: string;
  status: OrderStatus;
  total: number;
  items: Line[];
  eta_minutes: number;
  remaining_minutes: number;
  timeline: OrderTimelineEvent[];
}

export interface Placement {
  status: "PLACED" | "SECOND_CONFIRMATION_REQUIRED";
  order: OrderView | null;
  preview: Preview | null;
}

export interface PersonalTokenInfo {
  id: string;
  expires_at: string;
}

export interface GeneratedToken {
  token: string;
  id: string;
}

export interface PlaceSuggestion {
  place_id: string;
  label: string;
}

export interface RestaurantFilters {
  query?: string;
  cuisine?: string | null;
  diet?: Diet | null;
  allergens?: Allergen[];
  max_price?: number | null;
  max_total?: number | null;
  max_eta?: number | null;
  min_rating?: number;
  min_spice?: number;
  max_spice?: number;
  limit?: number;
}

export interface CartEditPayload {
  dish_id: string;
  quantity: number;
  operation: CartOperation;
  replace_dish_id?: string | null;
  constraints?: Partial<Restrictions>;
  expected_version?: number | null;
}

export type LocalitiesMap = Record<City, Record<string, [number, number]>>;

export interface ProviderAttempt {
  provider?: string;
  model?: string;
  status?: string;
  fallback?: boolean;
  [key: string]: unknown;
}

export type ChatSseEvent =
  | { event: "conversation"; conversation_id: string }
  | { event: "usage"; attempts: ProviderAttempt[] }
  | { event: "tool_start"; name: McpToolName }
  | { event: "tool_end"; name: McpToolName; success: boolean }
  | { event: "suggestion"; restaurant: string; dish: DishInfo }
  | { event: "suggestions"; items: { restaurant: string; dish: DishInfo }[]; has_more?: boolean }
  | { event: "cart"; cart: CartView }
  | { event: "preview"; cart: CartView; expires_at: string; again: boolean }
  | { event: "order"; order: OrderView }
  | { event: "text_delta"; text: string }
  | { event: "reply"; kind: ReplyKind; text: string }
  | { event: "done" }
  | { event: "error"; message: string };

export interface ToolTraceItem {
  id: string;
  name: McpToolName;
  status: "running" | "success" | "error";
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  kind?: ReplyKind;
  streaming?: boolean;
  tools?: ToolTraceItem[];
  providerLabel?: string;
  suggestion?: { restaurant: string; dish: DishInfo };
  suggestions?: { restaurant: string; dish: DishInfo }[];
  hasMoreSuggestions?: boolean;
  preview?: { cart: CartView; expires_at: string; again: boolean };
  order?: OrderView;
  createdAt: string;
}

export interface SanitizedRestaurant {
  id: string;
  name: string;
  city: City;
  cuisine: string;
  lat: number;
  lng: number;
  rating: number;
  is_open: boolean;
}

export interface SanitizedDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface CatalogueDataset {
  restaurants: SanitizedRestaurant[];
  dishes: SanitizedDish[];
}
