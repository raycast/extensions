import { usePromise } from "@raycast/utils"
import type * as Effect from "effect/Effect"
import type * as ManagedRuntime from "effect/ManagedRuntime"
import { useRef } from "react"
import { GrokRuntime } from "./grok.ts"

type Services = ManagedRuntime.ManagedRuntime.Services<typeof GrokRuntime>

/** Propagate Raycast's request cancellation to the corresponding Effect fiber. */
export function useGrokPromise<Args extends unknown[], A, E>(
  make: (...args: Args) => Effect.Effect<A, E, Services>,
  args: Args,
) {
  const abortable = useRef<AbortController>(null)
  return usePromise(
    (...params: Args) => GrokRuntime.runPromise(make(...params), { signal: abortable.current?.signal }),
    args,
    {
      abortable,
    },
  )
}
