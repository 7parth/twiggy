import type {
  Allergen,
  City,
  Diet,
  LocalitiesMap,
  McpToolName,
  OrderStatus,
} from "./types";

export const CITIES: City[] = [
  "Bengaluru",
  "Chennai",
  "Delhi",
  "Hyderabad",
  "Mumbai",
  "Pune",
];

export const DIETS: {
  value: Diet;
  label: string;
  short: string;
  description: string;
}[] = [
  {
    value: "jain",
    label: "Jain",
    short: "Jain",
    description: "Strictest filter — only Jain-friendly vegetarian dishes.",
  },
  {
    value: "veg",
    label: "Vegetarian",
    short: "Veg",
    description: "Plant-based and dairy vegetarian dishes. No egg or meat.",
  },
  {
    value: "eggetarian",
    label: "Eggetarian",
    short: "Egg",
    description: "Vegetarian dishes plus egg-based preparations.",
  },
  {
    value: "nonveg",
    label: "Non-veg",
    short: "Non-veg",
    description: "All dishes allowed, subject to your allergen exclusions.",
  },
];

export const DIET_RANK: Record<Diet, number> = {
  jain: 0,
  veg: 1,
  eggetarian: 2,
  nonveg: 3,
};

export const ALLERGENS: { value: Allergen; label: string }[] = [
  { value: "peanut", label: "Peanut" },
  { value: "tree_nut", label: "Tree nut" },
  { value: "dairy", label: "Dairy" },
  { value: "egg", label: "Egg" },
  { value: "gluten", label: "Gluten" },
  { value: "shellfish", label: "Shellfish" },
  { value: "soy", label: "Soy" },
];

export const CUISINES = [
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Healthy",
  "Seafood",
  "Desserts",
] as const;

export const CUISINE_IMAGES: Record<string, string> = {
  "South Indian": "/assets/cuisine-south-indian.jpg",
  "North Indian": "/assets/cuisine-north-indian.jpg",
  Biryani: "/assets/cuisine-biryani.jpg",
  "Street Food": "/assets/cuisine-street-food.jpg",
  Chinese: "/assets/cuisine-chinese.jpg",
  Healthy: "/assets/cuisine-healthy.jpg",
  Seafood: "/assets/cuisine-seafood.jpg",
  Desserts: "/assets/cuisine-desserts.jpg",
};

export const DEFAULT_LOCALITIES: LocalitiesMap = {
  Bengaluru: {
    Central: [12.9716, 77.5946],
    Indiranagar: [12.9784, 77.6408],
    Koramangala: [12.9352, 77.6245],
  },
  Chennai: {
    Central: [13.0827, 80.2707],
    Adyar: [13.0067, 80.2572],
    "T Nagar": [13.0418, 80.2341],
  },
  Delhi: {
    Central: [28.6139, 77.209],
    Saket: [28.5245, 77.2066],
    "Hauz Khas": [28.5494, 77.2001],
  },
  Mumbai: {
    Central: [19.076, 72.8777],
    Bandra: [19.0607, 72.8362],
    Andheri: [19.1136, 72.8697],
  },
  Hyderabad: {
    Central: [17.385, 78.4867],
    Gachibowli: [17.4401, 78.3489],
    "Jubilee Hills": [17.4325, 78.4073],
  },
  Pune: {
    Central: [18.5204, 73.8567],
    Kothrud: [18.5074, 73.8077],
    Baner: [18.559, 73.7868],
  },
};

export const ORDER_STAGES: { status: OrderStatus; label: string }[] = [
  { status: "PLACED", label: "Placed" },
  { status: "ACCEPTED", label: "Accepted" },
  { status: "PREPARING", label: "Preparing" },
  { status: "OUT_FOR_DELIVERY", label: "On the way" },
  { status: "DELIVERED", label: "Delivered" },
];

export const TOOL_LABELS: Record<McpToolName, string> = {
  search_restaurants: "Searching open kitchens",
  get_menu: "Reading safe menu",
  add_to_cart: "Updating cart safely",
  view_cart: "Checking cart & budget",
  preview_order: "Locking preview snapshot",
  place_order: "Placing confirmed order",
  track_order: "Checking live order status",
  cancel_order: "Cancelling order",
};

export const ERROR_MESSAGES: Record<string, string> = {
  ALLERGEN_CONFLICT:
    "Blocked by your allergen guardrail — this dish contains a restricted ingredient.",
  DIET_CONFLICT:
    "Blocked by your dietary guardrail — this dish does not match your diet.",
  RESTAURANT_CLOSED:
    "This kitchen is currently closed and cannot accept orders.",
  OUTSIDE_DELIVERY_CITY:
    "This restaurant is outside your selected delivery city.",
  EXPLICIT_BUDGET_EXCEEDED:
    "That edit would exceed the spending limit set for this order.",
  ETA_EXCEEDED:
    "This cart exceeds the maximum delivery time limit you requested.",
  STALE_CART:
    "Your cart changed in another tab or turn. We refreshed it — please retry.",
  QUANTITY_LIMIT: "Maximum 100 portions per dish.",
  RESTAURANT_SWITCH_REQUIRES_APPROVAL:
    "Your cart holds items from another kitchen. Confirm to switch restaurants.",
  EMPTY_CART: "Your cart is empty — add a dish first.",
  INVALID_OR_EXPIRED_CONFIRMATION:
    "This preview expired or was already used. Generate a fresh preview.",
  STALE_CONFIRMATION:
    "Your cart or profile changed after previewing. Please preview again.",
  CANNOT_CANCEL:
    "This order is already being prepared or completed and can no longer be cancelled.",
  PROFILE_REQUIRED: "Complete your profile preferences before ordering.",
  NEON_AUTH_NOT_CONFIGURED:
    "Neon Auth is not configured on the backend yet. You can continue in Local Preview mode.",
  USE_LOCALITY_SELECTION:
    "Address autocomplete isn’t configured — choose your locality from the dropdown.",
  PLACES_UNAVAILABLE:
    "Address lookup is temporarily unavailable — choose a locality below.",
  TURN_IN_PROGRESS:
    "Genie is still finishing your previous message. Please wait a moment.",
  UNAUTHENTICATED: "Sign in to continue.",
  INVALID_SESSION: "Your session expired. Please sign in again.",
  AUTH_UNAVAILABLE: "Sign-in is temporarily unavailable. Please try again.",
  BACKEND_UNAVAILABLE: "Could not reach Twiggy. Please try again.",
  ORDER_NOT_FOUND: "We couldn’t find that order on your account.",
  CONVERSATION_NOT_FOUND: "This conversation expired. Start a new chat.",
  TOKEN_NOT_FOUND: "That MCP token no longer exists.",
  INVALID_PROFILE: "Please check your city, diet, allergens, and budget values.",
};

export function formatError(codeOrMessage: string): string {
  if (codeOrMessage in ERROR_MESSAGES) {
    return ERROR_MESSAGES[codeOrMessage];
  }
  return codeOrMessage || "Something went wrong. Please try again.";
}

export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function formatAllergen(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getCuisineImage(cuisine: string): string {
  return CUISINE_IMAGES[cuisine] ?? "/assets/cuisine-north-indian.jpg";
}
