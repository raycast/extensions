/**
 * Removes anything that looks like a Stripe secret, restricted or publishable key (masked or not) or a webhook
 * signing secret from text before it reaches a toast, the clipboard or a log. No Raycast imports here, so this
 * module is unit tested.
 *
 * The lookbehind (instead of `\b`) also catches keys glued to a word with an underscore, e.g. a secret key directly after "api_key_".
 * Object ids such as `ch_`, `pi_` or `cus_` are left alone.
 */
const STRIPE_SECRET_PATTERN = /(?<![A-Za-z0-9])(?:(?:sk|rk|pk)_(?:test|live)_|whsec_)[A-Za-z0-9*]+/g;

export const redactSecrets = (text: string): string => text.replace(STRIPE_SECRET_PATTERN, "[redacted key]");
