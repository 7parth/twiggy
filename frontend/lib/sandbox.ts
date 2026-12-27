import { DEFAULT_LOCALITIES, DIET_RANK } from "./constants";
import type {
  Allergen,
  CartEditPayload,
  CartView,
  CatalogueDataset,
  ChatSseEvent,
  City,
  Diet,
  DishInfo,
  Line,
  Menu,
  OrderStatus,
  OrderView,
  Profile,
  RestaurantFilters,
  Restrictions,
  SanitizedDish,
  SanitizedRestaurant,
} from "./types";

let cachedCatalogue: CatalogueDataset | null = null;

export async function loadCatalogue(): Promise<CatalogueDataset> {
  if (cachedCatalogue) return cachedCatalogue;
  const response = await fetch("/data/catalogue.json");
  if (!response.ok) {
    throw new Error("Could not load catalogue dataset");
  }
  cachedCatalogue = (await response.json()) as CatalogueDataset;
  return cachedCatalogue;
}

export function distanceKm(
  a: [number, number],
  b: [number, number]
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function travelMinutes(
  rest: SanitizedRestaurant,
  profile: Profile
): number {
  const cityLocs = DEFAULT_LOCALITIES[profile.city] ?? DEFAULT_LOCALITIES.Bengaluru;
  const dest = cityLocs[profile.locality] ?? cityLocs.Central;
  return Math.ceil((distanceKm(dest, [rest.lat, rest.lng]) * 60) / 20);
}

export function stricterDiet(a?: Diet | null, b?: Diet | null): Diet | null {
  if (!a && !b) return null;
  if (!a) return b ?? null;
  if (!b) return a;
  return DIET_RANK[a] <= DIET_RANK[b] ? a : b;
}

export function combineRestrictions(
  a: Restrictions,
  b: Partial<Restrictions>
): Restrictions {
  const tighter = (x?: number | null, y?: number | null) =>
    x && y ? Math.min(x, y) : x ?? y ?? null;
  return {
    diet: stricterDiet(a.diet, b.diet),
    allergens: Array.from(new Set([...(a.allergens ?? []), ...(b.allergens ?? [])])),
    max_total: tighter(a.max_total, b.max_total),
    max_eta: tighter(a.max_eta, b.max_eta),
  };
}

export function dishUnsafeReason(
  dish: SanitizedDish,
  profile: Profile,
  extra: Partial<Restrictions> = {}
): string | null {
  const blockedAllergens = new Set([
    ...profile.allergens,
    ...(extra.allergens ?? []),
  ]);
  if (dish.allergens.some((a) => blockedAllergens.has(a))) {
    return "ALLERGEN_CONFLICT";
  }
  const activeDiet = stricterDiet(profile.diet, extra.diet) ?? profile.diet;
  if (activeDiet === "jain" && !dish.jain_friendly) {
    return "DIET_CONFLICT";
  }
  if ((activeDiet === "jain" || activeDiet === "veg") && dish.veg_type !== "veg") {
    return "DIET_CONFLICT";
  }
  if (activeDiet === "eggetarian" && dish.veg_type === "nonveg") {
    return "DIET_CONFLICT";
  }
  return null;
}

function toDishInfo(
  dish: SanitizedDish,
  travel: number
): DishInfo {
  return {
    id: dish.id,
    name: dish.name,
    price: dish.price,
    veg_type: dish.veg_type,
    jain_friendly: dish.jain_friendly,
    spice_level: dish.spice_level,
    rating: dish.rating,
    allergens: dish.allergens,
    prep_minutes: dish.prep_minutes,
    eta_minutes: dish.prep_minutes + travel,
  };
}

export function searchCatalogue(
  dataset: CatalogueDataset,
  profile: Profile,
  filters: RestaurantFilters = {},
  includeClosed = false
): Menu[] {
  const query = (filters.query ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  const cuisine = (filters.cuisine ?? "").trim().toLowerCase();
  const minSpice = filters.min_spice ?? 0;
  const maxSpice = filters.max_spice ?? 5;
  const minRating = filters.min_rating ?? 0;
  const priceLimit =
    filters.max_price && filters.max_total
      ? Math.min(filters.max_price, filters.max_total)
      : filters.max_price ?? filters.max_total ?? null;

  const restById = new Map<string, SanitizedRestaurant>();
  for (const r of dataset.restaurants) {
    if (r.city !== profile.city) continue;
    if (!includeClosed && !r.is_open) continue;
    if (r.rating < minRating) continue;
    if (cuisine && !r.cuisine.toLowerCase().includes(cuisine)) continue;
    restById.set(r.id, r);
  }

  const dishesByRest = new Map<string, DishInfo[]>();
  for (const d of dataset.dishes) {
    const rest = restById.get(d.restaurant_id);
    if (!rest) continue;
    if (d.spice_level < minSpice || d.spice_level > maxSpice) continue;
    if (priceLimit && d.price > priceLimit) continue;
    if (query) {
      const endsDigit = /\d$/.test(query);
      const hit = endsDigit
        ? rest.name.toLowerCase() === query
        : rest.name.toLowerCase().includes(query) ||
          rest.cuisine.toLowerCase().includes(query) ||
          d.name.toLowerCase().includes(query);
      if (!hit) continue;
    }
    if (dishUnsafeReason(d, profile, filters)) continue;
    const travel = travelMinutes(rest, profile);
    const info = toDishInfo(d, travel);
    if (filters.max_eta && info.eta_minutes > filters.max_eta) continue;
    const bucket = dishesByRest.get(rest.id) ?? [];
    bucket.push(info);
    dishesByRest.set(rest.id, bucket);
  }

  const menus: Menu[] = [];
  for (const rest of restById.values()) {
    const dishes = dishesByRest.get(rest.id) ?? [];
    if (!dishes.length && !includeClosed) continue;
    dishes.sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id));
    menus.push({
      id: rest.id,
      name: rest.name,
      cuisine: rest.cuisine,
      city: rest.city,
      is_open: rest.is_open,
      rating: rest.rating,
      dishes: dishes.slice(0, 3),
    });
  }

  menus.sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id));
  return menus.slice(0, filters.limit ?? 12);
}

export function getFullMenu(
  dataset: CatalogueDataset,
  profile: Profile,
  restaurantId: string
): Menu | null {
  const rest = dataset.restaurants.find((r) => r.id === restaurantId);
  if (!rest || rest.city !== profile.city) return null;
  const travel = travelMinutes(rest, profile);
  const dishes = dataset.dishes
    .filter(
      (d) => d.restaurant_id === rest.id && !dishUnsafeReason(d, profile)
    )
    .map((d) => toDishInfo(d, travel))
    .sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id));
  return {
    id: rest.id,
    name: rest.name,
    cuisine: rest.cuisine,
    city: rest.city,
    is_open: rest.is_open,
    rating: rest.rating,
    dishes,
  };
}

export function applyLocalCartEdit(
  dataset: CatalogueDataset,
  profile: Profile,
  current: CartView,
  edit: CartEditPayload
): CartView {
  if (
    edit.expected_version !== undefined &&
    edit.expected_version !== null &&
    current.version !== edit.expected_version
  ) {
    throw new Error("STALE_CART");
  }

  const itemMap = new Map<string, number>(
    current.items.map((l) => [l.dish_id, l.quantity])
  );
  let restaurantId = current.restaurant_id;
  let rules: Restrictions = {
    diet: current.constraints.diet ?? null,
    allergens: [...(current.constraints.allergens ?? [])],
    max_total: current.constraints.max_total ?? null,
    max_eta: current.constraints.max_eta ?? null,
  };

  if (edit.operation === "remove") {
    if (!itemMap.has(edit.dish_id)) throw new Error("ITEM_NOT_FOUND");
    itemMap.delete(edit.dish_id);
  } else {
    const dish = dataset.dishes.find((d) => d.id === edit.dish_id);
    if (!dish) throw new Error("DISH_NOT_FOUND");
    if (edit.operation === "set" && !itemMap.has(edit.dish_id)) {
      throw new Error("ITEM_NOT_FOUND");
    }
    if (itemMap.size > 0 && dish.restaurant_id !== restaurantId) {
      if (edit.operation !== "replace_restaurant") {
        throw new Error("RESTAURANT_SWITCH_REQUIRES_APPROVAL");
      }
      itemMap.clear();
    }
    if (edit.operation === "replace") {
      if (!edit.replace_dish_id || !itemMap.has(edit.replace_dish_id)) {
        throw new Error("ITEM_NOT_FOUND");
      }
      itemMap.delete(edit.replace_dish_id);
    }
    restaurantId = dish.restaurant_id;
    rules = combineRestrictions(rules, edit.constraints ?? {});
    const existingQty = edit.operation === "set" ? 0 : itemMap.get(dish.id) ?? 0;
    const nextQty = existingQty + edit.quantity;
    if (nextQty > 100) throw new Error("QUANTITY_LIMIT");
    itemMap.set(dish.id, nextQty);
  }

  if (itemMap.size === 0) {
    return {
      version: current.version + 1,
      restaurant_id: null,
      items: [],
      total: 0,
      eta_minutes: 0,
      over_budget: false,
      constraints: { allergens: [] },
    };
  }

  const rest = dataset.restaurants.find((r) => r.id === restaurantId);
  if (!rest) throw new Error("RESTAURANT_NOT_FOUND");
  if (!rest.is_open) throw new Error("RESTAURANT_CLOSED");
  if (rest.city !== profile.city) throw new Error("OUTSIDE_DELIVERY_CITY");

  const travel = travelMinutes(rest, profile);
  const lines: Line[] = [];
  let total = 0;
  let eta = 0;

  for (const [dishId, qty] of itemMap.entries()) {
    const dish = dataset.dishes.find((d) => d.id === dishId);
    if (!dish) throw new Error("INVALID_CART");
    const conflict = dishUnsafeReason(dish, profile, rules);
    if (conflict) throw new Error(conflict);
    total += dish.price * qty;
    eta = Math.max(eta, dish.prep_minutes + travel);
    lines.push({
      dish_id: dish.id,
      name: dish.name,
      quantity: qty,
      unit_price: dish.price,
    });
  }

  if (rules.max_total && total > rules.max_total) {
    throw new Error("EXPLICIT_BUDGET_EXCEEDED");
  }
  if (rules.max_eta && eta > rules.max_eta) {
    throw new Error("ETA_EXCEEDED");
  }

  return {
    version: current.version + 1,
    restaurant_id: restaurantId,
    items: lines.sort((a, b) => a.dish_id.localeCompare(b.dish_id)),
    total,
    eta_minutes: eta,
    over_budget: total > profile.budget,
    constraints: rules,
  };
}

export interface LocalPendingAction {
  action: "place" | "switch" | "cancel";
  confirmationId?: string;
  stage?: 1 | 2;
  expiresAt?: string;
  edit?: CartEditPayload;
  orderId?: string;
}

export interface LocalGenieState {
  pending: LocalPendingAction | null;
  lastSearch: {
    query: string;
    rules: Restrictions;
    minSpice: number;
    maxSpice: number;
    qty: number;
    shown: string[];
    options: { restaurant: string; dish: DishInfo }[];
  } | null;
  orderId: string | null;
  dietary: { diet?: Diet | null; allergens: Allergen[] };
}

const STAGE_SEQUENCE: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];
const STAGE_FRACTIONS = [0, 0.06, 0.15, 0.7, 1];

export function advanceLocalOrder(order: OrderView, nowMs = Date.now()): OrderView {
  if (order.status === "CANCELLED" || order.status === "DELIVERED") {
    return { ...order, remaining_minutes: 0 };
  }
  const placedMs = new Date(order.timeline[0]?.at ?? nowMs).getTime();
  // Demo uses 4 real seconds per simulated delivery minute so live progression is visibly smooth.
  const scaleSec = 4;
  const elapsedSec = Math.max(0, (nowMs - placedMs) / 1000);
  const totalSec = Math.max(20, order.eta_minutes * scaleSec);

  const timeline = [...order.timeline];
  let status: OrderStatus = order.status;

  for (let i = 1; i < STAGE_SEQUENCE.length; i++) {
    const dueSec = totalSec * STAGE_FRACTIONS[i];
    if (elapsedSec >= dueSec) {
      const target = STAGE_SEQUENCE[i];
      if (!timeline.some((e) => e.status === target)) {
        timeline.push({
          status: target,
          at: new Date(placedMs + dueSec * 1000).toISOString(),
        });
      }
      status = target;
    }
  }

  const remaining =
    status === "DELIVERED"
      ? 0
      : Math.max(1, Math.ceil((totalSec - elapsedSec) / scaleSec));

  return {
    ...order,
    status,
    remaining_minutes: remaining,
    timeline,
  };
}

function parseAllergens(text: string): Allergen[] {
  const lower = text.toLowerCase();
  const out: Allergen[] = [];
  if (/no\s+peanuts?|without\s+peanuts?|peanut[- ]free/.test(lower)) out.push("peanut");
  if (/no\s+tree\s*nuts?|nut[- ]free/.test(lower)) out.push("tree_nut");
  if (/no\s+dairy|dairy[- ]free|no\s+milk/.test(lower)) out.push("dairy");
  if (/no\s+eggs?|egg[- ]free/.test(lower)) out.push("egg");
  if (/no\s+gluten|gluten[- ]free/.test(lower)) out.push("gluten");
  if (/no\s+shellfish|shellfish[- ]free/.test(lower)) out.push("shellfish");
  if (/no\s+soy|soy[- ]free/.test(lower)) out.push("soy");
  return out;
}

function parseDiet(text: string): Diet | null {
  const lower = text.toLowerCase();
  if (/\bjain\b/.test(lower)) return "jain";
  if (/\bvegetarian\b|\bpure\s+veg\b|\bveg\b/.test(lower)) return "veg";
  if (/\beggetarian\b/.test(lower)) return "eggetarian";
  return null;
}

function parseMaxTotal(text: string): number | null {
  text = text.replace(/(\d),(?=\d)/g, "$1");
  const match = text.match(/(under|below|max|within|budget)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})(?!\d|\s*min)/i);
  if (match) return Number(match[2]) - (/under|below/i.test(match[1]) ? 1 : 0);
  const rupee = text.match(/₹\s*(\d{2,5})/);
  return rupee ? Number(rupee[1]) : null;
}

function parseMaxEta(text: string): number | null {
  const match = text.match(/(?:in|within|under|max)\s*(\d{1,3})\s*(?:min|mins|minutes)/i);
  return match ? Number(match[1]) : null;
}

function parseQuantity(text: string): number {
  const words: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    ten: 10,
  };
  const digit = text.match(/(?:make\s+it|set\s+to|order|add)?\s*(\d{1,2})\s*(?:x|×|portions?|plates?|bowls?)?/i);
  if (digit && !/under|₹|min|rs/i.test(text.slice(Math.max(0, (digit.index ?? 0) - 8), (digit.index ?? 0) + 12))) {
    return Math.min(100, Math.max(1, Number(digit[1])));
  }
  for (const [word, num] of Object.entries(words)) {
    if (new RegExp(`\\b${word}\\b`, "i").test(text)) return num;
  }
  return 1;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runLocalGenieTurn(params: {
  text: string;
  dataset: CatalogueDataset;
  profile: Profile;
  cart: CartView;
  orders: OrderView[];
  state: LocalGenieState;
  onEvent: (event: ChatSseEvent) => void;
  onCartChange: (cart: CartView) => void;
  onOrderAdd: (order: OrderView) => void;
  onOrderUpdate: (order: OrderView) => void;
}): Promise<LocalGenieState> {
  const { text, dataset, profile, cart, orders, state, onEvent, onCartChange, onOrderAdd, onOrderUpdate } = params;
  const clean = text.toLowerCase().trim().replace(/[.!]+$/, "");
  const nextState: LocalGenieState = {
    ...state,
    pending: null,
    dietary: { ...state.dietary },
  };

  onEvent({ event: "usage", attempts: [{ provider: "local-sandbox", model: "dataset-preview" }] });

  const emitTool = async <T,>(
    name: "search_restaurants" | "get_menu" | "add_to_cart" | "view_cart" | "preview_order" | "place_order" | "track_order" | "cancel_order",
    fn: () => T | Promise<T>
  ): Promise<T> => {
    onEvent({ event: "tool_start", name });
    await wait(180);
    try {
      const value = await fn();
      onEvent({ event: "tool_end", name, success: true });
      return value;
    } catch (error) {
      onEvent({ event: "tool_end", name, success: false });
      throw error;
    }
  };

  const showPreview = (targetCart: CartView, again = false, existingExpiry?: string) => {
    const expiresAt = existingExpiry ?? new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const needsExtra = targetCart.total > 2000 || targetCart.over_budget;
    nextState.pending = {
      action: "place",
      confirmationId: `local-${Date.now()}`,
      stage: again ? 2 : 1,
      expiresAt,
    };
    onEvent({ event: "preview", cart: targetCart, expires_at: expiresAt, again });
    const summary = targetCart.items
      .map((i) => `${i.quantity} × ${i.name} (₹${i.unit_price} each)`)
      .join(", ");
    let note = targetCart.over_budget ? " This exceeds your default budget." : "";
    if (again) {
      note += " Please confirm this amount again.";
    } else if (needsExtra) {
      note += " I’ll ask for a second confirmation.";
    }
    onEvent({
      event: "reply",
      kind: "preview",
      text: `${summary}. Total ₹${targetCart.total} · ${targetCart.eta_minutes} min to ${profile.locality}, ${profile.city}.${note} Place this order?`,
    });
    onEvent({ event: "done" });
    return nextState;
  };

  if (["yes", "confirm", "yes please", "yes, please", "place it", "confirm order"].includes(clean)) {
    if (!state.pending) {
      onEvent({
        event: "reply",
        kind: "clarify",
        text: "There’s no pending approval. Would you like a fresh cart preview?",
      });
      onEvent({ event: "done" });
      return nextState;
    }
    const pending = state.pending;
    if (pending.action === "switch" && pending.edit) {
      try {
        const updated = await emitTool("add_to_cart", () =>
          applyLocalCartEdit(dataset, profile, cart, pending.edit!)
        );
        onCartChange(updated);
        onEvent({ event: "cart", cart: updated });
        await emitTool("preview_order", () => updated);
        return showPreview(updated);
      } catch {
        onEvent({
          event: "reply",
          kind: "blocked",
          text: "I couldn’t switch the cart with your current preferences.",
        });
        onEvent({ event: "done" });
        return nextState;
      }
    }
    if (pending.action === "cancel" && pending.orderId) {
      const target = orders.find((o) => o.order_id === pending.orderId);
      if (!target || !["PLACED", "ACCEPTED"].includes(target.status)) {
        onEvent({
          event: "reply",
          kind: "blocked",
          text: "That order can no longer be cancelled.",
        });
        onEvent({ event: "done" });
        return nextState;
      }
      const cancelled = await emitTool("cancel_order", () => ({
        ...target,
        status: "CANCELLED" as OrderStatus,
        remaining_minutes: 0,
        timeline: [...target.timeline, { status: "CANCELLED" as OrderStatus, at: new Date().toISOString() }],
      }));
      onOrderUpdate(cancelled);
      onEvent({ event: "order", order: cancelled });
      onEvent({ event: "reply", kind: "cancelled", text: "Your order was cancelled." });
      onEvent({ event: "done" });
      return nextState;
    }
    if (pending.action === "place") {
      if (!cart.items.length) {
        onEvent({ event: "reply", kind: "blocked", text: "Your cart is empty." });
        onEvent({ event: "done" });
        return nextState;
      }
      const needsExtra = cart.total > 2000 || cart.over_budget;
      await emitTool("place_order", () => true);
      if (pending.stage === 1 && needsExtra) {
        return showPreview(cart, true, pending.expiresAt);
      }
      const nowIso = new Date().toISOString();
      const order: OrderView = {
        order_id: crypto.randomUUID(),
        status: "PLACED",
        total: cart.total,
        items: cart.items,
        eta_minutes: cart.eta_minutes,
        remaining_minutes: cart.eta_minutes,
        timeline: [{ status: "PLACED", at: nowIso }],
      };
      onOrderAdd(order);
      onCartChange({
        version: cart.version + 1,
        restaurant_id: null,
        items: [],
        total: 0,
        eta_minutes: 0,
        over_budget: false,
        constraints: { allergens: [] },
      });
      nextState.orderId = order.order_id;
      nextState.lastSearch = null;
      onEvent({ event: "order", order });
      onEvent({
        event: "reply",
        kind: "placed",
        text: `Order placed for ₹${order.total}. Estimated delivery in ${order.eta_minutes} minutes.`,
      });
      onEvent({ event: "done" });
      return nextState;
    }
  }

  if (["no", "cancel", "never mind", "nevermind", "stop"].includes(clean)) {
    onEvent({
      event: "reply",
      kind: "message",
      text: "I’ve stopped here. Your cart is unchanged.",
    });
    onEvent({ event: "done" });
    return nextState;
  }

  const parsedDiet = parseDiet(text);
  const parsedAllergens = parseAllergens(text);
  const extraRules: Restrictions = {
    diet: stricterDiet(state.dietary.diet, parsedDiet),
    allergens: Array.from(new Set([...state.dietary.allergens, ...parsedAllergens])),
    max_total: parseMaxTotal(text),
    max_eta: parseMaxEta(text),
  };
  nextState.dietary = {
    diet: extraRules.diet ?? null,
    allergens: extraRules.allergens ?? [],
  };

  if (/\b(preview|checkout)\b|\bplace\s+(?:my\s+|the\s+)?order\b/i.test(clean)) {
    if (!cart.items.length) {
      onEvent({ event: "reply", kind: "blocked", text: "Your cart is empty." });
      onEvent({ event: "done" });
      return nextState;
    }
    await emitTool("preview_order", () => cart);
    return showPreview(cart);
  }

  if (/\bcancel\b.*\border\b/i.test(clean)) {
    const oid = state.orderId ?? orders[0]?.order_id;
    const found = oid ? orders.find((o) => o.order_id === oid) : undefined;
    if (!found) {
      onEvent({ event: "reply", kind: "clarify", text: "Which order would you like to cancel?" });
      onEvent({ event: "done" });
      return nextState;
    }
    const fresh = await emitTool("track_order", () => advanceLocalOrder(found));
    onOrderUpdate(fresh);
    onEvent({ event: "order", order: fresh });
    nextState.pending = { action: "cancel", orderId: fresh.order_id };
    onEvent({ event: "reply", kind: "clarify", text: "Cancel this order?" });
    onEvent({ event: "done" });
    return nextState;
  }

  if (/\b(track|status)\b|\bwhere\s+(?:is|'s)\s+(?:my\s+|the\s+)?order\b/i.test(clean)) {
    const oid = state.orderId ?? orders[0]?.order_id;
    if (!oid) {
      onEvent({
        event: "reply",
        kind: "clarify",
        text: "You don’t have an active order yet. Want me to find something tasty?",
      });
      onEvent({ event: "done" });
      return nextState;
    }
    const found = orders.find((o) => o.order_id === oid);
    if (!found) {
      onEvent({ event: "reply", kind: "clarify", text: "Which order would you like to check?" });
      onEvent({ event: "done" });
      return nextState;
    }
    const fresh = await emitTool("track_order", () => advanceLocalOrder(found));
    onOrderUpdate(fresh);
    onEvent({ event: "order", order: fresh });
    onEvent({
      event: "reply",
      kind: "tracked",
      text: `Your order is ${fresh.status.toLowerCase().replace(/_/g, " ")}. ${fresh.remaining_minutes} minutes remaining.`,
    });
    onEvent({ event: "done" });
    return nextState;
  }

  if (/^(show\s+)?(my\s+)?cart|view\s+cart/i.test(clean)) {
    const viewed = await emitTool("view_cart", () => cart);
    onEvent({ event: "cart", cart: viewed });
    onEvent({
      event: "reply",
      kind: "cart",
      text: viewed.items.length
        ? `Your cart total is ₹${viewed.total} (${viewed.eta_minutes} min ETA).`
        : "Your cart is currently empty.",
    });
    onEvent({ event: "done" });
    return nextState;
  }

  if (/make\s+it\s+|set\s+quantity|change\s+quantity/i.test(clean) && cart.items.length) {
    const qty = parseQuantity(clean);
    const target = cart.items[cart.items.length - 1];
    try {
      const updated = await emitTool("add_to_cart", () =>
        applyLocalCartEdit(dataset, profile, cart, {
          dish_id: target.dish_id,
          quantity: qty,
          operation: "set",
          expected_version: cart.version,
          constraints: extraRules,
        })
      );
      onCartChange(updated);
      onEvent({ event: "cart", cart: updated });
      await emitTool("preview_order", () => updated);
      return showPreview(updated);
    } catch (error) {
      onEvent({
        event: "reply",
        kind: "blocked",
        text: `I couldn’t update the quantity (${(error as Error).message}).`,
      });
      onEvent({ event: "done" });
      return nextState;
    }
  }

  if (/swap|replace|less\s+spicy/i.test(clean) && cart.items.length && cart.restaurant_id) {
    const target =
      cart.items.find((i) =>
        i.name
          .toLowerCase()
          .replace(/[()]/g, "")
          .split(/\s+/)
          .some((w) => w.length > 2 && clean.includes(w))
      ) ?? cart.items[cart.items.length - 1];
    const menu = await emitTool("get_menu", () =>
      getFullMenu(dataset, profile, cart.restaurant_id!)
    );
    const current = menu?.dishes.find((d) => d.id === target.dish_id);
    const maxSpice =
      /less\s+spicy|milder/i.test(clean) && current
        ? Math.max(0, current.spice_level - 1)
        : 5;
    const alt = menu?.dishes.find(
      (d) =>
        d.id !== target.dish_id &&
        d.spice_level <= maxSpice &&
        !extraRules.allergens?.some((a) => d.allergens.includes(a))
    );
    if (!alt || !menu) {
      onEvent({
        event: "reply",
        kind: "unavailable",
        text: "I couldn’t find a safer, milder swap on this kitchen’s menu.",
      });
      onEvent({ event: "done" });
      return nextState;
    }
    onEvent({ event: "suggestion", restaurant: menu.name, dish: alt });
    try {
      const updated = await emitTool("add_to_cart", () =>
        applyLocalCartEdit(dataset, profile, cart, {
          dish_id: alt.id,
          replace_dish_id: target.dish_id,
          quantity: target.quantity,
          operation: "replace",
          expected_version: cart.version,
          constraints: extraRules,
        })
      );
      onCartChange(updated);
      onEvent({ event: "cart", cart: updated });
      await emitTool("preview_order", () => updated);
      return showPreview(updated);
    } catch {
      onEvent({
        event: "reply",
        kind: "blocked",
        text: "That swap couldn’t satisfy your current spending or dietary limits.",
      });
      onEvent({ event: "done" });
      return nextState;
    }
  }

  if (/^(remove|delete)/i.test(clean) && cart.items.length) {
    const target =
      cart.items.find((i) =>
        i.name
          .toLowerCase()
          .replace(/[()]/g, "")
          .split(/\s+/)
          .some((w) => w.length > 2 && clean.includes(w))
      ) ?? cart.items[cart.items.length - 1];
    const updated = await emitTool("add_to_cart", () =>
      applyLocalCartEdit(dataset, profile, cart, {
        dish_id: target.dish_id,
        quantity: 1,
        operation: "remove",
        expected_version: cart.version,
      })
    );
    onCartChange(updated);
    onEvent({ event: "cart", cart: updated });
    if (!updated.items.length) {
      onEvent({ event: "reply", kind: "cart", text: "Your cart is now empty." });
      onEvent({ event: "done" });
      return nextState;
    }
    await emitTool("preview_order", () => updated);
    return showPreview(updated);
  }

  // Card numbers refer to the latest page of results.
  const pick = clean.match(/^(?:add|order|pick)\s+(?:that|it|#?(\d+))$/);
  if (pick) {
    const search = state.lastSearch;
    const chosen = search?.options[Number(pick[1] ?? 1) - 1];
    if (!search || !chosen) {
      onEvent({ event: "reply", kind: "clarify", text: "Which dish would you like to add?" });
      onEvent({ event: "done" });
      return nextState;
    }
    const constraints = combineRestrictions(search.rules, extraRules);
    try {
      const updated = await emitTool("add_to_cart", () =>
        applyLocalCartEdit(dataset, profile, cart, {
          dish_id: chosen.dish.id,
          quantity: 1,
          operation: "add",
          expected_version: cart.version,
          constraints,
        })
      );
      onCartChange(updated);
      onEvent({ event: "cart", cart: updated });
      await emitTool("preview_order", () => updated);
      return showPreview(updated);
    } catch (error) {
      const code = (error as Error).message;
      if (code === "RESTAURANT_SWITCH_REQUIRES_APPROVAL") {
        nextState.pending = {
          action: "switch",
          edit: {
            dish_id: chosen.dish.id,
            quantity: 1,
            operation: "replace_restaurant",
            expected_version: cart.version,
            constraints,
          },
        };
        onEvent({
          event: "reply",
          kind: "clarify",
          text: `Replace your current cart with 1 × ${chosen.dish.name} from ${chosen.restaurant}?`,
        });
        onEvent({ event: "done" });
        return nextState;
      }
      onEvent({ event: "reply", kind: "blocked", text: `Blocked: ${code}` });
      onEvent({ event: "done" });
      return nextState;
    }
  }

  // Ambiguous generic prompt -> ask one clarifying question
  if (/^(hi|hello|hey|help|hungry|get me food|get me dinner|surprise me|food)$/i.test(clean)) {
    onEvent({
      event: "reply",
      kind: "clarify",
      text: "Which dish or cuisine are you in the mood for, and any spice or budget limit?",
    });
    onEvent({ event: "done" });
    return nextState;
  }

  // Extract food query words
  const isMore = /^(?:more|show more|more please|more options|show more options|more choices|any more|(?:any )?other options|another(?: one)?|next(?: option| ones)?|something else|what else|else|different(?: options?)?)\??$/.test(clean);
  const previous = isMore ? state.lastSearch : null;
  if (isMore && !previous) {
    onEvent({ event: "reply", kind: "clarify", text: "Which dish or cuisine should I look for?" });
    onEvent({ event: "done" });
    return nextState;
  }
  const isSearchOnly = isMore || /^(find|show|suggest|recommend|search)/i.test(clean);
  if (isSearchOnly && !isMore) nextState.lastSearch = null;
  const spicy = /\bspicy\b|\bhot\b|\bfiery\b/i.test(clean);
  const mild = /\bmild\b|\bnot spicy\b|\bnon[- ]spicy\b/i.test(clean);
  const qty = previous?.qty ?? parseQuantity(text);
  const minSpice = previous?.minSpice ?? (spicy && !mild ? 4 : 0);
  const maxSpice = previous?.maxSpice ?? (mild ? 2 : 5);
  const rules = previous ? combineRestrictions(previous.rules, extraRules) : extraRules;
  const shown = new Set(previous?.shown);

  const keywordStop = new Set([
    "order", "get", "me", "add", "find", "show", "suggest", "recommend", "search",
    "something", "anything", "a", "an", "the", "with", "under", "below", "within",
    "max", "in", "for", "no", "without", "peanut", "peanuts", "dairy", "gluten",
    "egg", "eggs", "soy", "shellfish", "tree", "nut", "nuts", "spicy", "hot",
    "mild", "veg", "vegetarian", "jain", "eggetarian", "that", "arrives", "arrive",
    "minutes", "minute", "mins", "min", "please", "i'm", "im", "am", "from", "rs",
    "inr", "of", "to", "two", "three", "four", "five", "one", "ten", "bowls",
    "plates", "portions", "portion", "budget", "food", "dinner", "lunch", "breakfast",
    "and", "or", "best", "top", "options", "choices", "dishes", "meals", "items",
  ]);
  const tokens = clean
    .replace(/[₹,\d]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !keywordStop.has(t));
  const query = previous?.query ?? tokens.join(" ").trim();

  await emitTool("view_cart", () => cart);
  if (rules.max_total != null && rules.max_total - cart.total < qty) {
    onEvent({ event: "reply", kind: "blocked", text: "Your cart leaves too little room within that limit." });
    onEvent({ event: "done" });
    return nextState;
  }
  const menus = await emitTool("search_restaurants", () =>
    searchCatalogue(dataset, profile, {
      query,
      diet: rules.diet ?? undefined,
      allergens: rules.allergens,
      max_price: rules.max_total
        ? Math.floor((rules.max_total - cart.total) / qty)
        : undefined,
      max_eta: rules.max_eta ?? undefined,
      min_spice: minSpice,
      max_spice: maxSpice,
      limit: 25,
    })
  );

  const candidates: Array<{ menu: Menu; dish: DishInfo }> = [];
  for (const m of menus) {
    for (const d of m.dishes) {
      if (!shown.has(d.id)) candidates.push({ menu: m, dish: d });
    }
  }

  if (!candidates.length) {
    onEvent({
      event: "reply",
      kind: "unavailable",
      text: isMore
        ? "That’s all the matches I found with your current preferences."
        : `I couldn’t find an open match in ${profile.city} that satisfies all your safety, spice, and budget rules. Try another dish or looser budget.`,
    });
    onEvent({ event: "done" });
    return nextState;
  }

  candidates.sort(
    (a, b) =>
      Number(a.menu.id !== cart.restaurant_id) -
        Number(b.menu.id !== cart.restaurant_id) ||
      b.dish.rating - a.dish.rating ||
      a.dish.eta_minutes - b.dish.eta_minutes ||
      a.dish.price - b.dish.price
  );
  const best = candidates[0];
  onEvent({ event: "suggestion", restaurant: best.menu.name, dish: best.dish });

  if (isSearchOnly) {
    const kitchens = new Set<string>();
    const firstPicks: typeof candidates = [];
    const remaining: typeof candidates = [];
    for (const candidate of candidates) {
      const kitchen = candidate.menu.id;
      (kitchens.has(kitchen) ? remaining : firstPicks).push(candidate);
      kitchens.add(kitchen);
    }
    const options = [...firstPicks, ...remaining].slice(0, 3).map(({ menu, dish }) => ({
      restaurant: menu.name,
      dish,
    }));
    for (const { dish } of options) shown.add(dish.id);
    nextState.lastSearch = { query, rules, qty, minSpice, maxSpice, shown: [...shown], options };
    onEvent({ event: "suggestions", items: options, has_more: candidates.length > options.length });
    onEvent({
      event: "reply",
      kind: "suggestion",
      text: options.length === 1
        ? `${best.dish.name} from ${best.menu.name} is ₹${best.dish.price} and takes about ${best.dish.eta_minutes} minutes.`
        : `Here are ${options.length}${isMore ? " more" : ""} options that match your preferences.`,
    });
    onEvent({ event: "done" });
    return nextState;
  }

  const edit: CartEditPayload = {
    dish_id: best.dish.id,
    quantity: qty,
    operation: "add",
    expected_version: cart.version,
    constraints: extraRules,
  };

  if (cart.items.length && cart.restaurant_id !== best.menu.id) {
    nextState.pending = {
      action: "switch",
      edit: { ...edit, operation: "replace_restaurant" },
    };
    onEvent({
      event: "reply",
      kind: "clarify",
      text: `Replace your current cart with ${qty} × ${best.dish.name} from ${best.menu.name}?`,
    });
    onEvent({ event: "done" });
    return nextState;
  }

  try {
    const updated = await emitTool("add_to_cart", () =>
      applyLocalCartEdit(dataset, profile, cart, edit)
    );
    onCartChange(updated);
    onEvent({ event: "cart", cart: updated });
    await emitTool("preview_order", () => updated);
    return showPreview(updated);
  } catch (error) {
    const code = (error as Error).message;
    onEvent({
      event: "reply",
      kind: "blocked",
      text: code.includes("BUDGET")
        ? "That would exceed the spending limit for this cart."
        : `I couldn’t add that dish (${code}).`,
    });
    onEvent({ event: "done" });
    return nextState;
  }
}

export function getDefaultProfile(): Profile {
  return {
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    locality: "Indiranagar",
    address: "100 Feet Road, Indiranagar",
    place_id: null,
    budget: 500,
  };
}

export function getEmptyCart(): CartView {
  return {
    version: 0,
    restaurant_id: null,
    items: [],
    total: 0,
    eta_minutes: 0,
    over_budget: false,
    constraints: { allergens: [] },
  };
}

export function isCity(value: string): value is City {
  return ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"].includes(value);
}
