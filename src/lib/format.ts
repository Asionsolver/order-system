const bdtFormatter = new Intl.NumberFormat("en-BD", {
  style: "currency",
  currency: "BDT",
  maximumFractionDigits: 0,
});

const orderTimeFormatter = new Intl.DateTimeFormat("en-BD", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  day: "2-digit",
  month: "short",
});

export function formatBdt(amount: number): string {
  return bdtFormatter.format(amount);
}

export function formatOrderTime(isoDate: string): string {
  return orderTimeFormatter.format(new Date(isoDate));
}

export function generateClientUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
