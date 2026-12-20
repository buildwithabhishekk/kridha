import { useState, useEffect, useCallback } from "react";

interface FetchState<T> {
  data: T;
  loading: boolean;
  error: string | null;
  refetch: () => void;
  isStale: boolean;
}

function useFetch<T>(
  url: string,
  fallback: T,
  options?: { skip?: boolean },
): FetchState<T> {
  const [tick, setTick] = useState(0);
  const currentKey = options?.skip ? null : `${url}::${tick}`;

  const [result, setResult] = useState<{
    key: string | null;
    data: T;
    error: string | null;
    isStale: boolean;
  }>({
    key: null,
    data: fallback,
    error: null,
    isStale: false,
  });

  useEffect(() => {
    if (!currentKey) return;
    const controller = new AbortController();

    const run = async () => {
      try {
        const response = await fetch(url, {
          credentials: "include",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const json = await response.json();
        setResult({
          key: currentKey,
          data: json.data as T,
          error: null,
          isStale: false,
        });
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        setResult((prev) => ({
          key: currentKey,
          data: prev.data,
          error: err instanceof Error ? err.message : "An error occurred",
          isStale: true,
        }));
      }
    };

    void run();
    return () => controller.abort();
  }, [url, currentKey]);

  const refetch = useCallback(() => setTick((prev) => prev + 1), []);

  return {
    data: result.data,
    loading: currentKey !== null && result.key !== currentKey,
    error: result.error,
    refetch,
    isStale: result.isStale,
  };
}

export { useFetch };
