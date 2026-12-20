/**
 * Browser geolocation hook with automatic Gorakhpur fallback on permission denial or timeout.
 */

"use client";

import { useState, useEffect, useCallback } from "react";

// Geolocation state exposed to buyer discovery screens.
interface GeoState {
  lat: number | null;
  lng: number | null;
  error: string | null;
  loading: boolean;
  retry: () => void;
}

export const GORAKHPUR_FALLBACK = { lat: 26.713254, lng: 83.330011 };

export function useGeolocation(): GeoState {
  const [attempt, setAttempt] = useState(0);
  const [coords, setCoords] = useState<{
    resolvedAttempt: number;
    lat: number | null;
    lng: number | null;
    error: string | null;
  }>({
    resolvedAttempt: -1,
    lat: null,
    lng: null,
    error: null,
  });

  useEffect(() => {
    let active = true;

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      queueMicrotask(() => {
        if (!active) return;
        setCoords({
          resolvedAttempt: attempt,
          lat: GORAKHPUR_FALLBACK.lat,
          lng: GORAKHPUR_FALLBACK.lng,
          error: "Location नहीं मिली — manual select करें",
        });
      });
      return () => {
        active = false;
      };
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!active) return;
        setCoords({
          resolvedAttempt: attempt,
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          error: null,
        });
      },
      () => {
        if (!active) return;
        setCoords({
          resolvedAttempt: attempt,
          lat: GORAKHPUR_FALLBACK.lat,
          lng: GORAKHPUR_FALLBACK.lng,
          error: "Location नहीं मिली — manual select करें",
        });
      },
      { timeout: 10_000, maximumAge: 300_000, enableHighAccuracy: false },
    );

    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setAttempt((prev) => prev + 1);
  }, []);

  return {
    lat: coords.lat,
    lng: coords.lng,
    error: coords.error,
    loading: coords.resolvedAttempt !== attempt,
    retry,
  };
}
