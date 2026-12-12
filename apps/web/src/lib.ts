import type {
  DayRow,
  Flag,
  LockSource,
  Pressure,
  TokenRow,
} from "@overhang/core";

export const DAY = 86400;
export const missing = "Not available";
export const flagText: Record<Flag, string> = {
  no_price: "Coingecko has no current price.",
  thin_market: "Pools hold under $10,000 or traded under $1,000 today.",
  stale_price: "No trade in the last 7 days.",
  value_exceeds_fdv:
    "The locked value is larger than the whole token, so the price or decimals look wrong.",
  paper_price:
    "Pools hold under a thousandth of the token’s paper value, so its dollar price is not a price anyone could sell at.",
};

export function money(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return missing;
  if (value > 0 && value < 0.01) return "<$0.01";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    notation: Math.abs(value) >= 1000 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(value) >= 1000 ? 1 : 2,
  }).format(value);
}

export function price(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return missing;
  if (value > 0 && value < 0.0000000001) return "<$0.0000000001";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits:
      value > 0 && value < 1
        ? Math.min(10, Math.ceil(-Math.log10(value)) + 3)
        : 2,
  }).format(value);
}

export function number(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return missing;
  if (value > 0 && value < 10 ** -digits)
    return `<${new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(10 ** -digits)}`;
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: digits,
  }).format(value);
}

// Pressure ratios (days of volume, multiples of liquidity). "<1" would hide that
// 0.95 days is nearly a full day, so small values keep their decimals.
export function ratio(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return missing;
  const digits = Math.abs(value) < 10 ? 2 : Math.abs(value) < 100 ? 1 : 0;
  if (value > 0 && value < 0.01) return "<0.01";
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(value);
}

// Share of pool liquidity: a percentage up to 100%, a multiple beyond it, so the
// same quantity reads the same way everywhere ("47.1×", not "4,708.4%").
export function liquidityShare(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return missing;
  return value > 1 ? `${ratio(value)}×` : percent(value);
}

export const compact = (value: number) =>
  new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
export const percent = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value)
    ? missing
    : new Intl.NumberFormat(undefined, {
        style: "percent",
        maximumFractionDigits: 1,
        minimumFractionDigits: 1,
      }).format(value);
export const logPercent = (value: number | null | undefined) =>
  value == null ? missing : percent(Math.expm1(value));
export const short = (address: string) =>
  `${address.slice(0, 4)}…${address.slice(-4)}`;
export const tokenHref = (mint: string) =>
  `#/token/${encodeURIComponent(mint)}`;
export const explorerLink = (address: string) =>
  `https://explorer.solana.com/address/${encodeURIComponent(address)}`;
// Both formats were opened in a browser on 10 Dec 2026 and showed the matching lock.
export const sourceLink = (address: string, source: LockSource) =>
  source === "streamflow"
    ? `https://app.streamflow.finance/contract/solana/mainnet/${encodeURIComponent(address)}`
    : `https://lock.jup.ag/escrow/${encodeURIComponent(address)}`;
// Lock contracts can store times far beyond what a JavaScript Date can hold
// (one real cliff is 809,515,294,771,598 seconds). Format those as text, not a crash.
export const OUT_OF_RANGE_DATE = "Date out of range";
const MAX_DATE_MS = 8.64e15;
const validMs = (ms: number) => Number.isFinite(ms) && Math.abs(ms) <= MAX_DATE_MS;

export const date = (day: number, options?: Intl.DateTimeFormatOptions) => {
  const ms = day * DAY * 1000;
  if (!validMs(ms)) return OUT_OF_RANGE_DATE;
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...options,
    timeZone: "UTC",
  }).format(new Date(ms));
};
export const timestamp = (unix: number) => {
  const ms = unix * 1000;
  if (!validMs(ms)) return OUT_OF_RANGE_DATE;
  return `${new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(ms))} UTC`;
};

export const PRESSURE_THRESHOLDS = {
  volume: { notable: 1, heavy: 5 },
  liquidity: { notable: 0.1, heavy: 0.5 },
} as const;

export function pressureOf(
  days: number | null,
  liquidity: number | null,
): Pressure | null {
  if (days == null && liquidity == null) return null;
  if (
    (days ?? 0) >= PRESSURE_THRESHOLDS.volume.heavy ||
    (liquidity ?? 0) >= PRESSURE_THRESHOLDS.liquidity.heavy
  ) return "heavy";
  if (
    (days ?? 0) >= PRESSURE_THRESHOLDS.volume.notable ||
    (liquidity ?? 0) >= PRESSURE_THRESHOLDS.liquidity.notable
  ) return "notable";
  return "light";
}

export function metrics(token: TokenRow, horizon: 7 | 30 | 90) {
  const amount =
    horizon === 7
      ? token.next7d
      : horizon === 30
        ? token.next30d
        : token.next90d;
  const usd =
    horizon === 7
      ? token.next7dUsd
      : horizon === 30
        ? token.next30dUsd
        : token.next90dUsd;
  const volume =
    usd != null && token.volume24hUsd > 0 ? usd / token.volume24hUsd : null;
  const liquidity =
    usd != null && token.liquidityUsd > 0 ? usd / token.liquidityUsd : null;
  return {
    amount,
    usd,
    volume,
    liquidity,
    pressure: pressureOf(volume, liquidity),
  };
}

export function bucketDays(
  days: DayRow[],
  start: number,
  count: number,
  width: number,
): DayRow[] {
  const buckets = Array.from({ length: Math.ceil(count / width) }, (_, i) => ({
    day: start + i * width,
    cliff: 0,
    linear: 0,
    locks: 0,
  }));
  for (const row of days) {
    const index = Math.floor((row.day - start) / width);
    if (row.day < start || row.day >= start + count) continue;
    const bucket = buckets[index];
    if (bucket) {
      bucket.cliff += row.cliff;
      bucket.linear += row.linear;
      bucket.locks += row.locks;
    }
  }
  return buckets;
}

export function isSolanaAddress(address: string): boolean {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return false;
  let value = 0n;
  for (const char of address)
    value = value * 58n + BigInt(alphabet.indexOf(char));
  let bytes = 0;
  while (value > 0n) {
    bytes++;
    value >>= 8n;
  }
  return bytes + (address.match(/^1*/)?.[0].length ?? 0) === 32;
}

export function calendarFile(
  mint: string,
  symbol: string,
  day: number,
  amount: number,
  generatedAt: string,
): string {
  const stamp = (d: number) =>
    new Date(d * DAY * 1000).toISOString().slice(0, 10).replaceAll("-", "");
  const escape = (text: string) =>
    text
      .replaceAll("\\", "\\\\")
      // a bare carriage return would end the line in a CRLF calendar file
      .replaceAll("\r\n", "\\n")
      .replaceAll("\r", "\\n")
      .replaceAll("\n", "\\n")
      .replaceAll(",", "\\,")
      .replaceAll(";", "\\;");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Overhang//Token unlocks//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${mint}-${day}@overhang`,
    `DTSTAMP:${generatedAt.replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`,
    `DTSTART;VALUE=DATE:${stamp(day)}`,
    `DTEND;VALUE=DATE:${stamp(day + 1)}`,
    `SUMMARY:${escape(`${symbol} cliff unlock`)}`,
    `DESCRIPTION:${escape(`${number(amount)} ${symbol} scheduled to release. UTC date. Source: on-chain lock contracts. Mint: ${mint}. An unlock is not evidence of a sale.`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  // Fold by UTF-8 bytes so non-ASCII token symbols remain valid calendar text.
  return (
    lines
      .map((line) => {
        const parts: string[] = [];
        let part = "";
        for (const character of line) {
          if (new TextEncoder().encode(part + character).length > 73) {
            parts.push(part);
            part = " ";
          }
          part += character;
        }
        parts.push(part);
        return parts.join("\r\n");
      })
      .join("\r\n") + "\r\n"
  );
}

export function csv(
  rows: Record<string, unknown>[],
  columns: string[],
): string {
  const cell = (value: unknown) => {
    let text = value == null ? "" : String(value);
    if (typeof value === "string" && /^[=+@\-\t\r]/.test(text))
      text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return [
    columns.map(cell).join(","),
    ...rows.map((row) => columns.map((key) => cell(row[key])).join(",")),
  ].join("\r\n");
}

export function download(contents: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// "an 8.9% fall", "an 11.0% rise", "a 1.5% fall": the article follows how the number is said
export const withArticle = (numberText: string) =>
  `${/^(8|11(\D|$)|18(\D|$))/.test(numberText) ? "an" : "a"} ${numberText}`;
