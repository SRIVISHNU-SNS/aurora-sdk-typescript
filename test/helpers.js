import { Aurora } from "../dist/index.js";

export const API_KEY = "ask_test_secret";

/**
 * Client whose fetch answers from `replies` in order (the last reply repeats). Each reply is a
 * function of the recorded request. Retry delays are recorded in `sleeps` instead of waited.
 */
export function scriptedClient(replies, { realSleep = false, ...options } = {}) {
  const requests = [];
  const sleeps = [];
  const client = new Aurora({
    apiKey: API_KEY,
    ...options,
    fetch: async (url, init) => {
      const request = {
        url: new URL(url),
        method: init.method,
        headers: new Headers(init.headers),
        body: init.body === undefined ? undefined : JSON.parse(init.body),
        redirect: init.redirect,
        signal: init.signal,
      };
      requests.push(request);
      return replies[Math.min(requests.length, replies.length) - 1](request);
    },
  });
  if (!realSleep) {
    client.sleep = async (ms) => {
      sleeps.push(ms);
    };
  }
  return { client, requests, sleeps };
}

export function json(status, body, headers = {}) {
  return () => Response.json(body, { status, headers });
}

export function text(status, body, headers = {}) {
  return () => new Response(body, { status, headers });
}

export function networkError(error = new TypeError("fetch failed")) {
  return () => {
    throw error;
  };
}

/** Never answers; rejects with the signal's reason when the attempt is aborted, like fetch. */
export function hang(request) {
  // AbortSignal.timeout's timer does not keep Node alive; a real socket would, so this fake must.
  const socket = setInterval(() => {}, 1000);
  return new Promise((_, reject) => {
    request.signal.addEventListener(
      "abort",
      () => {
        clearInterval(socket);
        reject(request.signal.reason);
      },
      { once: true },
    );
  });
}
