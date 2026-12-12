/** Avoid scheduling DOM work for values that have not changed. */
export function setAttribute(element: HTMLElement, name: string, value: string): void {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}
export function setWidth(element: HTMLElement, value: string): void {
  if (element.style.width !== value) element.style.width = value;
}
export function setDataset(element: HTMLElement, name: string, value: string): void {
  if (element.dataset[name] !== value) element.dataset[name] = value;
}
