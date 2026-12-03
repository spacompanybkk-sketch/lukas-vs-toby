import { isPhone, type DeviceFacts } from './phone';

/**
 * Marks a phone once, at load, before any chunk: `<html data-device="phone">`. Every phone
 * difference hangs off it (CSS under `:root[data-device='phone']`, JS through `isPhoneDevice`).
 * Anything else (iPad, desktop, a touch laptop) is left exactly as it was: no attribute at all.
 * Returns whether the attribute was set.
 */
export function applyDeviceClass(facts: DeviceFacts, doc: Document): boolean {
  if (!isPhone(facts)) return false;
  doc.documentElement.dataset.device = 'phone';
  return true;
}

/** Whether the page was marked as a phone by `applyDeviceClass`. */
export function isPhoneDevice(doc: Document = document): boolean {
  return doc.documentElement.dataset.device === 'phone';
}
