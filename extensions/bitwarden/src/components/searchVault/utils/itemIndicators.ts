import { Item } from "~/types/vault";

export const hasTotp = (item: Item) => !!item.login?.totp;

export const hasPasskey = (item: Item) => (item.login?.fido2Credentials?.length ?? 0) > 0;
