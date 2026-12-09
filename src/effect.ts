import { Effect, Stream } from "effect";
import {
  type Aurora,
  AuroraError,
  type IterRequestsOptions,
  type RequestDetailResponse,
  type RequestListItem,
} from "./index.js";

/** Fetch a request as a lazy, interruptible Effect that fails with {@link AuroraError}. */
export function getRequest(
  client: Aurora,
  requestId: string,
): Effect.Effect<RequestDetailResponse, AuroraError> {
  return fromOperation((signal) => client.requests.get(requestId, { signal }));
}

/**
 * Run any Aurora operation as a lazy, interruptible Effect. SDK failures land in the error
 * channel as {@link AuroraError}; anything else (such as an invalid argument) is a defect.
 */
export function fromOperation<T>(
  operation: (signal: AbortSignal) => Promise<T>,
): Effect.Effect<T, AuroraError> {
  return Effect.tryPromise({ try: operation, catch: (cause) => cause }).pipe(
    Effect.catchAll((cause) => (cause instanceof AuroraError ? Effect.fail(cause) : Effect.die(cause))),
  );
}

/** Stream every request across pages; interrupting the stream aborts the in-flight page fetch. */
export function iterRequests(
  client: Aurora,
  options: Omit<IterRequestsOptions, "signal"> = {},
): Stream.Stream<RequestListItem, AuroraError> {
  const abortOnClose = Effect.acquireRelease(
    Effect.sync(() => new AbortController()),
    (controller) => Effect.sync(() => controller.abort()),
  );
  return Stream.unwrapScoped(
    Effect.map(abortOnClose, ({ signal }) =>
      Stream.fromAsyncIterable(client.iterRequests({ ...options, signal }), (cause) => cause),
    ),
  ).pipe(
    Stream.catchAll((cause) => (cause instanceof AuroraError ? Stream.fail(cause) : Stream.die(cause))),
  );
}
