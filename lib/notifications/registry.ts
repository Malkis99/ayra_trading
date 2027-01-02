/** Capabilities are deliberately off until a real server producer/delivery exists. */

/**
 * NOTIF-02A: the «upcoming important event» producer and its switch in the settings, both only once the owner has
 * confirmed 0011 in the working database and set NEXT_PUBLIC_MARKET_NOTIFICATIONS=1 (docs/notifications-market-upcoming.md).
 */
export const marketNotificationsOn = () => process.env.NEXT_PUBLIC_MARKET_NOTIFICATIONS === "1";
export const billingNotificationsOn = () => process.env.NEXT_PUBLIC_BILLING_NOTIFICATIONS === "1";
export const CHANNELS = ["site", "web_push", "telegram", "email", "mobile_push"] as const;
export type NotificationChannel = (typeof CHANNELS)[number];
export const TYPES = {
  // not «15 / 5 minutes before»: the collector's runs give no such precision (market-upcoming.ts)
  market_upcoming: { group: "market", critical: false, available: marketNotificationsOn() },
  market_actual: { group: "market", critical: false, available: false },
  market_revision: { group: "market", critical: false, available: false },
  market_reminder_15: { group: "market", critical: false, available: false },
  market_reminder_5: { group: "market", critical: false, available: false },
  market_statement: { group: "market", critical: false, available: false },
  session_open: { group: "market", critical: false, available: false },
  session_close: { group: "market", critical: false, available: false },
  price_trigger: { group: "price", critical: false, available: false },
  quest: { group: "product", critical: false, available: false },
  streak: { group: "product", critical: false, available: false },
  daily_reward: { group: "product", critical: false, available: false },
  journal: { group: "product", critical: false, available: false },
  weekly_review: { group: "product", critical: false, available: false },
  billing_activated: { group: "billing", critical: false, available: billingNotificationsOn() },
  billing_renewed: { group: "billing", critical: false, available: billingNotificationsOn() },
  billing_ending: { group: "billing", critical: false, available: billingNotificationsOn() },
  billing_past_due: { group: "billing", critical: false, available: billingNotificationsOn() },
  billing_revoked: { group: "billing", critical: false, available: billingNotificationsOn() },
  billing_plan_changed: { group: "billing", critical: false, available: billingNotificationsOn() },
  billing_expired: { group: "billing", critical: false, available: billingNotificationsOn() },
  security_new_device: { group: "security", critical: true, available: false },
  security_suspicious: { group: "security", critical: true, available: false },
  sync_incident: { group: "security", critical: false, available: false },
  community: { group: "community", critical: false, available: false },
} as const satisfies Record<string, { group: string; critical: boolean; available: boolean }>;
export type NotificationType = keyof typeof TYPES;
export const TYPE_CODES = Object.keys(TYPES) as NotificationType[];
export const isNotificationType = (value: string): value is NotificationType => Object.hasOwn(TYPES, value);
export const isCriticalType = (value: string) => isNotificationType(value) && TYPES[value].critical;

export function channelAvailable(type: NotificationType, channel: NotificationChannel): boolean {
  return TYPES[type].available && channel === "site";
}
