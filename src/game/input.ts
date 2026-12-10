/** Physical-key controls with a fallback for browser/assistive input without code. */
export function flightKey(event: Pick<KeyboardEvent, "code" | "key">): string {
  if (event.code) return event.code;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  return ({ w: "KeyW", a: "KeyA", s: "KeyS", d: "KeyD", " ": "Space", Esc: "Escape" } as Record<string, string>)[key] ?? key;
}
