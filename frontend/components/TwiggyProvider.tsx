"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ApiError,
  cancelOrderApi,
  clearCartApi,
  editCartItem,
  fetchCart,
  fetchLocalities,
  fetchMenu,
  fetchOrders,
  fetchProfile,
  patchProfile,
  placeOrderApi,
  previewOrderApi,
  removeCartItem,
  updateCartQuantity,
} from "@/lib/api";
import { DEFAULT_LOCALITIES, formatError } from "@/lib/constants";
import {
  advanceLocalOrder,
  applyLocalCartEdit,
  getDefaultProfile,
  getEmptyCart,
  loadCatalogue,
  runLocalGenieTurn,
  type LocalGenieState,
} from "@/lib/sandbox";
import { streamGenieChat } from "@/lib/sse";
import type {
  CartEditPayload,
  CartView,
  CatalogueDataset,
  ChatMessage,
  LocalitiesMap,
  OrderView,
  Placement,
  Preview,
  Profile,
  ToolTraceItem,
} from "@/lib/types";

export type AppMode = "sandbox" | "live";

interface PendingSwitch {
  edit: CartEditPayload;
  dishName: string;
  restaurantName: string;
}

interface TwiggyContextValue {
  ready: boolean;
  mode: AppMode;
  sessionToken: string | null;
  profile: Profile;
  profileLoadedFromServer: boolean;
  localities: LocalitiesMap;
  catalogue: CatalogueDataset | null;
  cart: CartView;
  orders: OrderView[];
  restaurantNames: Record<string, string>;
  messages: ChatMessage[];
  conversationId: string | null;
  isStreaming: boolean;
  notice: { kind: "error" | "info" | "success"; text: string } | null;
  pendingSwitch: PendingSwitch | null;
  cartDrawerOpen: boolean;
  setCartDrawerOpen: (open: boolean) => void;
  clearNotice: () => void;
  pushNotice: (kind: "error" | "info" | "success", text: string) => void;
  setSessionToken: (token: string | null) => Promise<void>;
  refreshAll: () => Promise<void>;
  updateProfile: (patch: Partial<Profile>, placeSessionToken?: string | null) => Promise<Profile>;
  addOrEditCart: (edit: CartEditPayload, meta?: { dishName?: string; restaurantName?: string }) => Promise<boolean>;
  confirmSwitchRestaurant: () => Promise<void>;
  dismissSwitchRestaurant: () => void;
  setItemQuantity: (dishId: string, quantity: number) => Promise<void>;
  removeItem: (dishId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  createOrderPreview: () => Promise<Preview | null>;
  confirmOrderPlacement: (confirmationId: string) => Promise<Placement | null>;
  cancelOrder: (orderId: string) => Promise<OrderView | null>;
  sendChatMessage: (text: string) => Promise<void>;
  startNewChat: () => void;
  resolveRestaurantName: (restaurantId: string | null) => string;
}

const TwiggyContext = createContext<TwiggyContextValue | null>(null);

const STORAGE_KEYS = {
  token: "twiggy_session_token",
  profile: "twiggy_sandbox_profile",
  cart: "twiggy_sandbox_cart",
  orders: "twiggy_sandbox_orders",
  conversationId: "twiggy_conversation_id",
};

const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  kind: "message",
  text: "Tell me what you’re craving — budget, spice level, or delivery window — and I’ll build a safe cart and always preview before ordering.",
  createdAt: new Date(0).toISOString(),
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function TwiggyProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [sessionToken, setSessionTokenState] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile>(getDefaultProfile);
  const [profileLoadedFromServer, setProfileLoadedFromServer] = useState(false);
  const [localities, setLocalities] = useState<LocalitiesMap>(DEFAULT_LOCALITIES);
  const [catalogue, setCatalogue] = useState<CatalogueDataset | null>(null);
  const [cart, setCart] = useState<CartView>(getEmptyCart);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [restaurantNames, setRestaurantNames] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [notice, setNotice] = useState<TwiggyContextValue["notice"]>(null);
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch | null>(null);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  const localGenieRef = useRef<LocalGenieState>({
    pending: null,
    suggested: null,
    orderId: null,
    dietary: { diet: null, allergens: [] },
  });
  const cartRef = useRef(cart);
  const ordersRef = useRef(orders);
  const profileRef = useRef(profile);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const mode: AppMode = sessionToken ? "live" : "sandbox";

  const pushNotice = useCallback((kind: "error" | "info" | "success", text: string) => {
    setNotice({ kind, text });
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  // Auto-dismiss transient info/success banners.
  useEffect(() => {
    if (!notice || notice.kind === "error") return;
    const t = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Initial hydration
  useEffect(() => {
    let active = true;
    async function init() {
      const savedToken = window.localStorage.getItem(STORAGE_KEYS.token);
      const savedConv = window.localStorage.getItem(STORAGE_KEYS.conversationId);
      if (savedConv) setConversationId(savedConv);

      const savedProfile = readJson<Profile>(STORAGE_KEYS.profile, getDefaultProfile());
      const savedCart = readJson<CartView>(STORAGE_KEYS.cart, getEmptyCart());
      const savedOrders = readJson<OrderView[]>(STORAGE_KEYS.orders, []);

      setProfile(savedProfile);
      setCart(savedCart);
      setOrders(savedOrders.map((o) => advanceLocalOrder(o)));

      // Public localities (falls back cleanly if backend isn't running).
      fetchLocalities()
        .then((data) => {
          if (active) setLocalities(data);
        })
        .catch(() => {});

      // Sanitized catalogue powers Local Preview Mode and instant hero showcase.
      try {
        const data = await loadCatalogue();
        if (active) {
          setCatalogue(data);
          const map: Record<string, string> = {};
          for (const r of data.restaurants) map[r.id] = r.name;
          setRestaurantNames((prev) => ({ ...map, ...prev }));
        }
      } catch {
        // Ignore if not available.
      }

      if (savedToken) {
        setSessionTokenState(savedToken);
        try {
          const [srvProfile, srvCart, srvOrders] = await Promise.all([
            fetchProfile(savedToken),
            fetchCart(savedToken),
            fetchOrders(savedToken),
          ]);
          if (!active) return;
          setProfile(srvProfile);
          setProfileLoadedFromServer(true);
          setCart(srvCart);
          setOrders(srvOrders);
        } catch (err) {
          if (!active) return;
          if (err instanceof ApiError && err.code === "PROFILE_REQUIRED") {
            setProfileLoadedFromServer(false);
          } else if (err instanceof ApiError && err.status === 401) {
            window.localStorage.removeItem(STORAGE_KEYS.token);
            setSessionTokenState(null);
            pushNotice("info", "Your session expired — switched back to Local Preview mode.");
          }
        }
      }
      if (active) setReady(true);
    }
    init();
    return () => {
      active = false;
    };
  }, [pushNotice]);

  // Persist sandbox state cleanly.
  useEffect(() => {
    if (!ready || sessionToken) return;
    window.localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
  }, [ready, sessionToken, profile]);

  useEffect(() => {
    if (!ready || sessionToken) return;
    window.localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(cart));
  }, [ready, sessionToken, cart]);

  useEffect(() => {
    if (!ready || sessionToken) return;
    window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
  }, [ready, sessionToken, orders]);

  // Resolve cart restaurant display name in live mode if missing.
  useEffect(() => {
    const rid = cart.restaurant_id;
    if (!rid || restaurantNames[rid] || !sessionToken) return;
    fetchMenu(sessionToken, rid)
      .then((menu) => {
        setRestaurantNames((prev) => ({ ...prev, [rid]: menu.name }));
      })
      .catch(() => {});
  }, [cart.restaurant_id, restaurantNames, sessionToken]);

  // Poll active orders (both live API and local simulator progression).
  useEffect(() => {
    if (!ready) return;
    const hasActive = orders.some(
      (o) => !["DELIVERED", "CANCELLED"].includes(o.status)
    );
    if (!hasActive) return;

    const timer = window.setInterval(async () => {
      if (sessionToken) {
        try {
          const fresh = await fetchOrders(sessionToken);
          setOrders(fresh);
        } catch {
          // Keep current view on transient errors.
        }
      } else {
        setOrders((prev) => prev.map((o) => advanceLocalOrder(o)));
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [ready, orders, sessionToken]);

  const refreshAll = useCallback(async () => {
    if (!sessionToken) return;
    try {
      const [srvProfile, srvCart, srvOrders] = await Promise.all([
        fetchProfile(sessionToken),
        fetchCart(sessionToken),
        fetchOrders(sessionToken),
      ]);
      setProfile(srvProfile);
      setProfileLoadedFromServer(true);
      setCart(srvCart);
      setOrders(srvOrders);
    } catch (err) {
      if (err instanceof ApiError) {
        pushNotice("error", formatError(err.code));
      }
    }
  }, [sessionToken, pushNotice]);

  const setSessionToken = useCallback(
    async (token: string | null) => {
      if (!token) {
        window.localStorage.removeItem(STORAGE_KEYS.token);
        setSessionTokenState(null);
        setProfileLoadedFromServer(false);
        setCart(readJson<CartView>(STORAGE_KEYS.cart, getEmptyCart()));
        setOrders(readJson<OrderView[]>(STORAGE_KEYS.orders, []).map((o) => advanceLocalOrder(o)));
        setProfile(readJson<Profile>(STORAGE_KEYS.profile, getDefaultProfile()));
        pushNotice("info", "Switched to Local Preview mode.");
        return;
      }
      window.localStorage.setItem(STORAGE_KEYS.token, token);
      setSessionTokenState(token);
      try {
        const srvProfile = await fetchProfile(token);
        setProfile(srvProfile);
        setProfileLoadedFromServer(true);
        const [srvCart, srvOrders] = await Promise.all([
          fetchCart(token),
          fetchOrders(token),
        ]);
        setCart(srvCart);
        setOrders(srvOrders);
        pushNotice("success", "Connected to live Twiggy backend.");
      } catch (err) {
        if (err instanceof ApiError && err.code === "PROFILE_REQUIRED") {
          setProfileLoadedFromServer(false);
          pushNotice("info", "Complete onboarding to activate your profile.");
        } else {
          window.localStorage.removeItem(STORAGE_KEYS.token);
          setSessionTokenState(null);
          pushNotice("error", err instanceof ApiError ? formatError(err.code) : "Could not authenticate session.");
        }
      }
    },
    [pushNotice]
  );

  const updateProfile = useCallback(
    async (patch: Partial<Profile>, placeSessionToken?: string | null): Promise<Profile> => {
      const current = profileRef.current;
      if (sessionToken) {
        const updated = await patchProfile(sessionToken, patch, placeSessionToken);
        setProfile(updated);
        setProfileLoadedFromServer(true);
        pushNotice("success", "Profile saved. Any unconfirmed checkout previews were invalidated.");
        return updated;
      }
      const next: Profile = {
        ...current,
        ...patch,
      };
      if (patch.city && patch.city !== current.city) {
        next.locality = patch.locality ?? "Central";
        next.address = patch.address ?? "";
        next.place_id = null;
      }
      setProfile(next);
      pushNotice("success", "Preferences updated for Local Preview.");
      return next;
    },
    [sessionToken, pushNotice]
  );

  const addOrEditCart = useCallback(
    async (
      edit: CartEditPayload,
      meta?: { dishName?: string; restaurantName?: string }
    ): Promise<boolean> => {
      try {
        if (sessionToken) {
          const updated = await editCartItem(sessionToken, {
            ...edit,
            expected_version: edit.expected_version ?? cartRef.current.version,
          });
          setCart(updated);
          if (updated.restaurant_id && meta?.restaurantName) {
            setRestaurantNames((prev) => ({
              ...prev,
              [updated.restaurant_id!]: meta.restaurantName!,
            }));
          }
          pushNotice(
            "success",
            meta?.dishName ? `Added ${meta.dishName} to your cart.` : "Cart updated."
          );
          return true;
        }
        const data = catalogue ?? (await loadCatalogue());
        if (!catalogue) setCatalogue(data);
        const updated = applyLocalCartEdit(data, profileRef.current, cartRef.current, {
          ...edit,
          expected_version: edit.expected_version ?? cartRef.current.version,
        });
        setCart(updated);
        pushNotice(
          "success",
          meta?.dishName ? `Added ${meta.dishName} to your cart.` : "Cart updated."
        );
        return true;
      } catch (err) {
        const code = err instanceof ApiError ? err.code : (err as Error).message;
        if (code === "RESTAURANT_SWITCH_REQUIRES_APPROVAL") {
          setPendingSwitch({
            edit,
            dishName: meta?.dishName ?? "this dish",
            restaurantName: meta?.restaurantName ?? "another kitchen",
          });
          return false;
        }
        if (code === "STALE_CART" && sessionToken) {
          fetchCart(sessionToken).then(setCart).catch(() => {});
        }
        pushNotice("error", formatError(code));
        return false;
      }
    },
    [sessionToken, catalogue, pushNotice]
  );

  const confirmSwitchRestaurant = useCallback(async () => {
    if (!pendingSwitch) return;
    const saved = pendingSwitch;
    setPendingSwitch(null);
    await addOrEditCart(
      {
        ...saved.edit,
        operation: "replace_restaurant",
        expected_version: cartRef.current.version,
      },
      { dishName: saved.dishName, restaurantName: saved.restaurantName }
    );
  }, [pendingSwitch, addOrEditCart]);

  const dismissSwitchRestaurant = useCallback(() => setPendingSwitch(null), []);

  const setItemQuantity = useCallback(
    async (dishId: string, quantity: number) => {
      if (quantity <= 0) {
        if (sessionToken) {
          const updated = await removeCartItem(sessionToken, dishId);
          setCart(updated);
        } else if (catalogue) {
          setCart(
            applyLocalCartEdit(catalogue, profileRef.current, cartRef.current, {
              dish_id: dishId,
              quantity: 1,
              operation: "remove",
            })
          );
        }
        return;
      }
      try {
        if (sessionToken) {
          const updated = await updateCartQuantity(sessionToken, dishId, quantity);
          setCart(updated);
        } else {
          const data = catalogue ?? (await loadCatalogue());
          setCart(
            applyLocalCartEdit(data, profileRef.current, cartRef.current, {
              dish_id: dishId,
              quantity,
              operation: "set",
            })
          );
        }
      } catch (err) {
        const code = err instanceof ApiError ? err.code : (err as Error).message;
        if (code === "STALE_CART" && sessionToken) {
          fetchCart(sessionToken).then(setCart).catch(() => {});
        }
        pushNotice("error", formatError(code));
      }
    },
    [sessionToken, catalogue, pushNotice]
  );

  const removeItem = useCallback(
    async (dishId: string) => {
      try {
        if (sessionToken) {
          setCart(await removeCartItem(sessionToken, dishId));
        } else {
          const data = catalogue ?? (await loadCatalogue());
          setCart(
            applyLocalCartEdit(data, profileRef.current, cartRef.current, {
              dish_id: dishId,
              quantity: 1,
              operation: "remove",
            })
          );
        }
      } catch (err) {
        const code = err instanceof ApiError ? err.code : (err as Error).message;
        pushNotice("error", formatError(code));
      }
    },
    [sessionToken, catalogue, pushNotice]
  );

  const clearCart = useCallback(async () => {
    try {
      if (sessionToken) {
        setCart(await clearCartApi(sessionToken));
      } else {
        setCart({ ...getEmptyCart(), version: cartRef.current.version + 1 });
      }
      pushNotice("info", "Cart cleared.");
    } catch (err) {
      const code = err instanceof ApiError ? err.code : (err as Error).message;
      pushNotice("error", formatError(code));
    }
  }, [sessionToken, pushNotice]);

  const createOrderPreview = useCallback(async (): Promise<Preview | null> => {
    try {
      if (sessionToken) {
        return await previewOrderApi(sessionToken);
      }
      if (!cartRef.current.items.length) {
        throw new Error("EMPTY_CART");
      }
      const needsExtra =
        cartRef.current.total > 2000 || cartRef.current.over_budget;
      return {
        cart: cartRef.current,
        confirmation_id: `preview-${Date.now()}`,
        expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        needs_second_confirmation: needsExtra,
        city: profileRef.current.city,
        locality: profileRef.current.locality,
      };
    } catch (err) {
      const code = err instanceof ApiError ? err.code : (err as Error).message;
      pushNotice("error", formatError(code));
      return null;
    }
  }, [sessionToken, pushNotice]);

  const confirmOrderPlacement = useCallback(
    async (confirmationId: string): Promise<Placement | null> => {
      try {
        if (sessionToken) {
          const result = await placeOrderApi(sessionToken, confirmationId);
          if (result.status === "PLACED" && result.order) {
            setOrders((prev) => [result.order!, ...prev]);
            setCart(await fetchCart(sessionToken));
            pushNotice("success", `Order placed for ₹${result.order.total}.`);
          }
          return result;
        }
        const current = cartRef.current;
        const needsExtra = current.total > 2000 || current.over_budget;
        if (needsExtra && !confirmationId.startsWith("stage2-")) {
          return {
            status: "SECOND_CONFIRMATION_REQUIRED",
            order: null,
            preview: {
              cart: current,
              confirmation_id: `stage2-${Date.now()}`,
              expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
              needs_second_confirmation: false,
              city: profileRef.current.city,
              locality: profileRef.current.locality,
            },
          };
        }
        const order: OrderView = {
          order_id: crypto.randomUUID(),
          status: "PLACED",
          total: current.total,
          items: current.items,
          eta_minutes: current.eta_minutes,
          remaining_minutes: current.eta_minutes,
          timeline: [{ status: "PLACED", at: new Date().toISOString() }],
        };
        setOrders((prev) => [order, ...prev]);
        setCart({ ...getEmptyCart(), version: current.version + 1 });
        pushNotice("success", `Order placed for ₹${order.total}.`);
        return { status: "PLACED", order, preview: null };
      } catch (err) {
        const code = err instanceof ApiError ? err.code : (err as Error).message;
        pushNotice("error", formatError(code));
        return null;
      }
    },
    [sessionToken, pushNotice]
  );

  const cancelOrder = useCallback(
    async (orderId: string): Promise<OrderView | null> => {
      try {
        if (sessionToken) {
          const updated = await cancelOrderApi(sessionToken, orderId);
          setOrders((prev) =>
            prev.map((o) => (o.order_id === orderId ? updated : o))
          );
          pushNotice("info", "Order cancelled.");
          return updated;
        }
        const existing = ordersRef.current.find((o) => o.order_id === orderId);
        if (!existing || !["PLACED", "ACCEPTED"].includes(existing.status)) {
          throw new Error("CANNOT_CANCEL");
        }
        const updated: OrderView = {
          ...existing,
          status: "CANCELLED",
          remaining_minutes: 0,
          timeline: [
            ...existing.timeline,
            { status: "CANCELLED", at: new Date().toISOString() },
          ],
        };
        setOrders((prev) =>
          prev.map((o) => (o.order_id === orderId ? updated : o))
        );
        pushNotice("info", "Order cancelled.");
        return updated;
      } catch (err) {
        const code = err instanceof ApiError ? err.code : (err as Error).message;
        pushNotice("error", formatError(code));
        return null;
      }
    },
    [sessionToken, pushNotice]
  );

  const sendChatMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isStreaming) return;
      const userId = `u-${Date.now()}`;
      const assistantId = `a-${Date.now() + 1}`;
      const now = new Date().toISOString();

      setMessages((prev) => [
        ...prev,
        { id: userId, role: "user", text, createdAt: now },
        {
          id: assistantId,
          role: "assistant",
          text: "",
          streaming: true,
          tools: [],
          createdAt: now,
        },
      ]);
      setIsStreaming(true);

      const applyEvent = (event: Parameters<typeof streamGenieChat>[2] extends (e: infer E) => void ? E : never) => {
        if (event.event === "conversation") {
          setConversationId(event.conversation_id);
          window.localStorage.setItem(STORAGE_KEYS.conversationId, event.conversation_id);
          return;
        }
        setMessages((prev) =>
          prev.map((msg) => {
            if (msg.id !== assistantId) return msg;
            switch (event.event) {
              case "usage": {
                const first = event.attempts?.[0];
                const provider =
                  typeof first?.provider === "string"
                    ? first.provider
                    : "local";
                const model =
                  typeof first?.model === "string" ? first.model : "";
                return {
                  ...msg,
                  providerLabel: model ? `${provider} · ${model}` : provider,
                };
              }
              case "tool_start": {
                const item: ToolTraceItem = {
                  id: `${event.name}-${Date.now()}-${msg.tools?.length ?? 0}`,
                  name: event.name,
                  status: "running",
                };
                return { ...msg, tools: [...(msg.tools ?? []), item] };
              }
              case "tool_end": {
                const tools = [...(msg.tools ?? [])];
                for (let i = tools.length - 1; i >= 0; i--) {
                  if (tools[i].name === event.name && tools[i].status === "running") {
                    tools[i] = {
                      ...tools[i],
                      status: event.success ? "success" : "error",
                    };
                    break;
                  }
                }
                return { ...msg, tools };
              }
              case "suggestion":
                return {
                  ...msg,
                  suggestion: { restaurant: event.restaurant, dish: event.dish },
                };
              case "cart":
                setCart(event.cart);
                return msg;
              case "preview":
                setCart(event.cart);
                return {
                  ...msg,
                  preview: {
                    cart: event.cart,
                    expires_at: event.expires_at,
                    again: event.again,
                  },
                };
              case "order":
                setOrders((curr) => {
                  const exists = curr.some((o) => o.order_id === event.order.order_id);
                  return exists
                    ? curr.map((o) =>
                        o.order_id === event.order.order_id ? event.order : o
                      )
                    : [event.order, ...curr];
                });
                return { ...msg, order: event.order };
              case "text_delta":
                return { ...msg, text: `${msg.text}${event.text}` };
              case "reply":
                // Replace provisional deltas with the canonical reply payload.
                return {
                  ...msg,
                  text: event.text,
                  kind: event.kind,
                  streaming: false,
                };
              case "error":
                return {
                  ...msg,
                  text: event.message,
                  kind: "blocked",
                  streaming: false,
                };
              case "done":
                return { ...msg, streaming: false };
              default:
                return msg;
            }
          })
        );
      };

      try {
        if (sessionToken) {
          await streamGenieChat(
            sessionToken,
            { message: text, conversation_id: conversationId },
            applyEvent
          );
          const freshCart = await fetchCart(sessionToken).catch(() => null);
          if (freshCart) setCart(freshCart);
        } else {
          const data = catalogue ?? (await loadCatalogue());
          if (!catalogue) setCatalogue(data);
          localGenieRef.current = await runLocalGenieTurn({
            text,
            dataset: data,
            profile: profileRef.current,
            cart: cartRef.current,
            orders: ordersRef.current,
            state: localGenieRef.current,
            onEvent: applyEvent,
            onCartChange: (c) => {
              cartRef.current = c;
              setCart(c);
            },
            onOrderAdd: (o) => {
              ordersRef.current = [o, ...ordersRef.current];
              setOrders(ordersRef.current);
            },
            onOrderUpdate: (o) => {
              ordersRef.current = ordersRef.current.map((x) =>
                x.order_id === o.order_id ? o : x
              );
              setOrders(ordersRef.current);
            },
          });
        }
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? formatError(err.code)
            : "Connection interrupted. Check your cart and orders before retrying.";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, text: msg, kind: "blocked", streaming: false }
              : m
          )
        );
      } finally {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m))
        );
        setIsStreaming(false);
      }
    },
    [isStreaming, sessionToken, conversationId, catalogue]
  );

  const startNewChat = useCallback(() => {
    setConversationId(null);
    window.localStorage.removeItem(STORAGE_KEYS.conversationId);
    localGenieRef.current = {
      pending: null,
      suggested: null,
      orderId: ordersRef.current[0]?.order_id ?? null,
      dietary: { diet: null, allergens: [] },
    };
    setMessages([WELCOME_MESSAGE]);
  }, []);

  const resolveRestaurantName = useCallback(
    (restaurantId: string | null) => {
      if (!restaurantId) return "";
      return restaurantNames[restaurantId] ?? restaurantId;
    },
    [restaurantNames]
  );

  const value = useMemo<TwiggyContextValue>(
    () => ({
      ready,
      mode,
      sessionToken,
      profile,
      profileLoadedFromServer,
      localities,
      catalogue,
      cart,
      orders,
      restaurantNames,
      messages,
      conversationId,
      isStreaming,
      notice,
      pendingSwitch,
      cartDrawerOpen,
      setCartDrawerOpen,
      clearNotice,
      pushNotice,
      setSessionToken,
      refreshAll,
      updateProfile,
      addOrEditCart,
      confirmSwitchRestaurant,
      dismissSwitchRestaurant,
      setItemQuantity,
      removeItem,
      clearCart,
      createOrderPreview,
      confirmOrderPlacement,
      cancelOrder,
      sendChatMessage,
      startNewChat,
      resolveRestaurantName,
    }),
    [
      ready,
      mode,
      sessionToken,
      profile,
      profileLoadedFromServer,
      localities,
      catalogue,
      cart,
      orders,
      restaurantNames,
      messages,
      conversationId,
      isStreaming,
      notice,
      pendingSwitch,
      cartDrawerOpen,
      clearNotice,
      pushNotice,
      setSessionToken,
      refreshAll,
      updateProfile,
      addOrEditCart,
      confirmSwitchRestaurant,
      dismissSwitchRestaurant,
      setItemQuantity,
      removeItem,
      clearCart,
      createOrderPreview,
      confirmOrderPlacement,
      cancelOrder,
      sendChatMessage,
      startNewChat,
      resolveRestaurantName,
    ]
  );

  return (
    <TwiggyContext.Provider value={value}>{children}</TwiggyContext.Provider>
  );
}

export function useTwiggy() {
  const ctx = useContext(TwiggyContext);
  if (!ctx) {
    throw new Error("useTwiggy must be used within TwiggyProvider");
  }
  return ctx;
}
