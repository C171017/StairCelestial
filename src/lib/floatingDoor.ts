/** Shared visual bounds for the finite portal pool. */
export const FLOATING_DOOR_COUNT = 21;

export function readReviewSeed() {
  if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
    const value = new URLSearchParams(window.location.search).get("reviewSeed");
    if (value !== null && Number.isFinite(Number(value))) return Number(value) >>> 0;
  }
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
