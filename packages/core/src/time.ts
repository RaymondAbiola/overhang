export const SECONDS_PER_DAY = 86_400;

// Unlock schedules are keyed by UTC day so that many recipient streams
// releasing on the same day collapse into one calendar event.
export function utcDay(unixSeconds: number): number {
  return Math.floor(unixSeconds / SECONDS_PER_DAY);
}
