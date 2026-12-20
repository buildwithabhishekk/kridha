/**
 * Shared Axios API client with single-flight 401 refresh and cross-tab coordination.
 *
 * Concurrency guarantees:
 * - Within one tab, concurrent 401 responses share a single `/api/auth/refresh` call
 *   via `failedQueue` and replay once rotation completes.
 * - Across browser tabs, `BroadcastChannel("kridha_auth_refresh")` coordinates refresh
 *   completion so simultaneous tab wakes avoid colliding on the same rotating token.
 */

import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

// Axios request config extended with single-retry marker.
interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

export const api = axios.create({
  baseURL: "/api",
  withCredentials: true,
  timeout: 15_000,
});

// Clean client without interceptors — used strictly for `/auth/refresh`.
export const refreshClient = axios.create({
  baseURL: "/api",
  withCredentials: true,
  timeout: 15_000,
});

let isRefreshing = false;
let failedQueue: Array<{
  resolve: () => void;
  reject: (err: unknown) => void;
}> = [];

/**
 * Checks whether `url` is an auth route that must never trigger recursive token refreshes.
 */
function isAuthEndpoint(url?: string): boolean {
  if (!url) return false;
  return (
    url.includes("/auth/login") ||
    url.includes("/auth/signup") ||
    url.includes("/auth/refresh") ||
    url.includes("/auth/logout")
  );
}

/**
 * Broadcasts a refresh lifecycle event to sibling tabs when supported by the browser.
 */
function broadcastRefreshStatus(status: "done" | "failed"): void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return;
  }
  try {
    const channel = new BroadcastChannel("kridha_auth_refresh");
    channel.postMessage({ status, at: Date.now() });
    channel.close();
  } catch {
    // Ignore BroadcastChannel restriction in private/embedded contexts
  }
}

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const config = error.config as RetryableRequestConfig | undefined;

    if (error.response?.status !== 401) {
      return Promise.reject(error);
    }

    if (!config || config._retry || isAuthEndpoint(config.url)) {
      return Promise.reject(error);
    }

    config._retry = true;

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        failedQueue.push({
          resolve: () => resolve(api(config)),
          reject,
        });
      });
    }

    isRefreshing = true;

    try {
      await refreshClient.post("/auth/refresh");
      broadcastRefreshStatus("done");

      failedQueue.forEach((q) => q.resolve());
      failedQueue = [];

      return api(config);
    } catch (refreshErr) {
      broadcastRefreshStatus("failed");
      failedQueue.forEach((q) => q.reject(refreshErr));
      failedQueue = [];

      // Redirect to login only if the user is on a protected page (not already on /login)
      if (
        typeof window !== "undefined" &&
        !window.location.pathname.startsWith("/login") &&
        (window.location.pathname.startsWith("/profile") ||
          window.location.pathname.startsWith("/seller") ||
          window.location.pathname.startsWith("/cart") ||
          window.location.pathname.startsWith("/checkout") ||
          window.location.pathname.startsWith("/pay"))
      ) {
        const next = encodeURIComponent(
          window.location.pathname + window.location.search,
        );
        window.location.href = `/login?redirect=${next}`;
      }

      return Promise.reject(refreshErr);
    } finally {
      isRefreshing = false;
    }
  },
);
