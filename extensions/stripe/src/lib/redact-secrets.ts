/**
 * Removes anything that looks like a Stripe secret, restricted or publishable key (masked or not) from text
 * before it reaches a toast, the clipboard or a log. No Raycast imports here, so this module is unit tested.
 */
const STRIPE_KEY_PATTERN = /\b(?:sk|rk|pk)_(?:test|live)_[A-Za-z0-9*]+/g;

export const redactSecrets = (text: string): string => text.replace(STRIPE_KEY_PATTERN, "[redacted key]");
