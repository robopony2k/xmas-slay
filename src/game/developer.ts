/** An explicit opt-in, never inferred from saved instrument preferences. */
export function developerMode(search = window.location?.search ?? ""): boolean {
  return new URLSearchParams(search).get("dev") === "1";
}
