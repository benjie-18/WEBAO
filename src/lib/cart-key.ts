export type CartInterval = "month" | "year" | "one-time";
export function cartKey(product: string, interval: CartInterval): string {
  return `${product}-${interval}`;
}
