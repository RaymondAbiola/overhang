import type { ShareCard } from "./share-data";

export const SHARE_WIDTH = 1200,
  SHARE_HEIGHT = 630;
export const SHARE_SERIF = "Overhang Share Serif",
  SHARE_SANS = "Overhang Share Sans";
export interface ShareFonts {
  serif: string;
  sans: string;
}
export type MeasureText = (
  text: string,
  size: number,
  family: string,
) => number;

const clean = (text: string) =>
  text.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ");
const xml = (text: string) =>
  clean(text).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[char]!,
  );

export function renderShareSvg(
  card: ShareCard,
  fonts: ShareFonts,
  measure: MeasureText,
) {
  if (
    ![fonts.serif, fonts.sans].every((font) =>
      /^data:font\/woff2;base64,[A-Za-z0-9+/]+=*$/.test(font),
    )
  )
    throw new Error("Embedded fonts are unavailable.");
  if (!/^https:\/\//.test(card.attributionUrl))
    throw new Error("Attribution is unavailable.");
  const ink = "#1c1b19",
    muted = "#5e5a53",
    green = "#1f5b47";
  const fit = (
    text: string,
    size: number,
    family: string,
    width: number,
    min = 18,
  ) => {
    while (size > min && measure(clean(text), size, family) > width) size--;
    if (measure(clean(text), size, family) > width)
      throw new Error("The finding is too long to fit legibly.");
    return size;
  };
  const text = (
    value: string,
    x: number,
    y: number,
    size = 22,
    family = SHARE_SANS,
    color = ink,
  ) =>
    `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" fill="${color}">${xml(value)}</text>`;
  const line = (
    value: string,
    x: number,
    y: number,
    size = 22,
    width = 1088,
    family = SHARE_SANS,
    color = ink,
  ) => text(value, x, y, fit(value, size, family, width), family, color);
  const wrapped = (value: string, y: number) => {
    const words = clean(value).split(/\s+/);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (measure(next, 21, SHARE_SANS) > 1088 && current) {
        lines.push(current);
        current = word;
      } else current = next;
    }
    if (current) lines.push(current);
    if (lines.length > 2)
      throw new Error("The context is too long to fit legibly.");
    return lines
      .map((value, index) => line(value, 56, y + index * 25, 21))
      .join("");
  };
  // Only the token's display name can be shortened. Its full mint stays in the footer.
  let title = clean(card.title);
  if (card.kind !== "study" && measure(title, 46, SHARE_SERIF) > 1088) {
    const chars = Array.from(title).slice(0, 240);
    while (
      chars.length &&
      measure(`${chars.join("")}…`, 46, SHARE_SERIF) > 1088
    )
      chars.pop();
    title = `${chars.join("")}…`;
  }
  const width = 1088 / card.metrics.length;
  const metrics = card.metrics
    .map((metric, index) => {
      const x = 56 + index * width;
      return (
        line(
          metric.value,
          x,
          322,
          index === 0 && card.kind !== "study" ? 104 : 76,
          width - 28,
          SHARE_SERIF,
          green,
        ) +
        line(metric.label, x, 361, 22, width - 28) +
        (metric.interval ? line(metric.interval, x, 393, 18, width - 28) : "")
      );
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_WIDTH}" height="${SHARE_HEIGHT}" viewBox="0 0 ${SHARE_WIDTH} ${SHARE_HEIGHT}" role="img" aria-labelledby="card-title card-desc">
<title id="card-title">${xml(card.title)}</title><desc id="card-desc">${xml(`${card.eyebrow}. ${card.finding} ${card.context}`)}</desc>
<defs><style>
@font-face{font-family:'${SHARE_SERIF}';font-style:normal;font-weight:400;src:url('${fonts.serif}') format('woff2')}
@font-face{font-family:'${SHARE_SANS}';font-style:normal;font-weight:400;src:url('${fonts.sans}') format('woff2')}
text{font-weight:400;font-kerning:normal;font-variant-numeric:tabular-nums}
</style></defs>
<rect width="1200" height="630" fill="#f7f4ee"/>
<path d="M56 34h25v5H56zm0 9h17v5H56zm0 9h9v5H56z" fill="${green}"/>
${text("overhang.", 94, 60, 38, SHARE_SERIF)}
${text("Solana supply, in perspective", 864, 55, 18, SHARE_SANS, muted)}
<path d="M56 88h1088M56 537h1088" stroke="#c5bdb0"/>
${text(card.eyebrow, 56, 125, 20, SHARE_SANS, green)}
${line(title, 56, 179, 46, 1088, SHARE_SERIF)}
${line(card.dates, 56, 216, 21, 1088, SHARE_SANS, muted)}
${metrics}
${line(card.finding, 56, 436, 24)}
${wrapped(card.context, 471)}
${line(card.note, 56, 520, 18, 1088, SHARE_SANS, muted)}
${line(card.snapshot, 56, 572, 18, 710, SHARE_SANS, muted)}
<a href="${xml(card.attributionUrl)}">${text("Powered by Coingecko API", 877, 572, 19, SHARE_SANS, green)}</a>
${line(card.identity, 56, 605, 16, 1088, SHARE_SANS, muted)}
</svg>`;
}
