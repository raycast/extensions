import { type CachedPromiseOptions, useCachedPromise } from "@raycast/utils";
import { accountScope } from "../api/client";

type Keyed<A extends unknown[], T> = (scope: string, name: string, ...args: A) => Promise<T>;

/**
 * `useCachedPromise` com a chave do cache separada por instância, conta e dado. O
 * `useCachedPromise` monta a chave só com os argumentos: sem o `name`, a biblioteca e o timer
 * (ambos sem argumentos) dividiriam a mesma entrada; sem o escopo, trocar de servidor ou de conta
 * mostraria os jogos do outro, e as ações iriam para um `gameId` que lá é outro jogo.
 */
export function useAccountPromise<A extends unknown[], T>(
  name: string,
  fn: (...args: A) => Promise<T>,
  args: A,
  options?: CachedPromiseOptions<Keyed<A, T>, undefined>,
) {
  return useCachedPromise<Keyed<A, T>>(
    (...all) => fn(...(all.slice(2) as A)),
    [accountScope(), name, ...args] as Parameters<Keyed<A, T>>,
    options,
  );
}
