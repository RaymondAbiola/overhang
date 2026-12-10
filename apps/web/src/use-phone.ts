import { useEffect, useState } from "react";

// Same breakpoint where the ranking table turns into stacked cards.
export const PHONE_QUERY = "(max-width: 639px)";

// Stacked cards are tall, so phones start with fewer of them.
export const rankingPage = (phone: boolean) => ({ first: phone ? 5 : 15, more: phone ? 10 : 30 });

export function useIsPhone(): boolean {
  const query = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(PHONE_QUERY).matches;
  const [phone, setPhone] = useState(query);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(PHONE_QUERY);
    const update = () => setPhone(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return phone;
}
