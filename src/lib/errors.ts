/** Turn database / Edge Function error codes into friendly copy. */
const MESSAGES: Record<string, string> = {
  INSUFFICIENT_STOCK: 'Sorry — one of your items just sold out in that size. Please update your cart.',
  PRODUCT_UNAVAILABLE: 'One of the items is no longer available.',
  INVALID_PHONE: 'Enter a valid Kenyan mobile number, e.g. 0712 345 678 or 0110 123 456.',
  INVALID_NAME: 'Please enter your name.',
  INVALID_CART: 'Your cart is empty.',
  INVALID_DELIVERY_ZONE: 'Please choose a delivery zone.',
  INVALID_DELIVERY_ADDRESS: 'Please enter a delivery address (building, street, landmark).',
  TOO_MANY_PENDING_ORDERS: 'You have several unpaid orders. Please complete or wait for them to expire.',
  NOT_AUTHENTICATED: 'Please sign in again.',
  FORBIDDEN: "You don't have permission to do that.",
  ORDER_EXPIRED: 'This order expired. Please place it again from your cart.',
  ORDER_ALREADY_PAID: 'This order has already been paid.',
  NOTHING_TO_PAY: 'Nothing left to pay on this order.',
  PROMPT_ALREADY_SENT: 'An M-Pesa prompt was just sent — check your phone.',
  TOO_MANY_ATTEMPTS: 'Too many payment attempts. Please wait a while and try again.',
  MPESA_UNAVAILABLE: 'M-Pesa could not send the prompt right now. Please try again.',
  IN_STOCK: 'Good news — this size is in stock now!',
  TOO_MANY_ALERTS: 'You already have many restock alerts on this number.',
  STOCK_CANNOT_BE_NEGATIVE: 'Stock cannot go below zero.',
  INVALID_STATUS_TRANSITION: 'That status change is not allowed for this order.',
  BALANCE_DUE: 'Collect the remaining balance before completing pickup.',
  ORDER_NOT_COLLECTABLE: 'This order cannot be collected (check its status).',
};

export function friendlyError(err: unknown): string {
  const e = err as { message?: string; error?: string; context?: { error?: string } } | null;
  const code = e?.error ?? e?.message ?? '';
  for (const key of Object.keys(MESSAGES)) {
    if (code.includes(key)) return MESSAGES[key];
  }
  if (/fetch|network/i.test(code)) return 'Network problem — check your connection and try again.';
  return code || 'Something went wrong. Please try again.';
}
