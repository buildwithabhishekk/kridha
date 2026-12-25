/**
 * Opt-in browser geolocation hook that defaults to Gorakhpur, UP on initial load
 * so visitors from any city immediately see the active wholesale marketplace.
 *
 * Zero `useEffect`: GPS is only requested when the user explicitly triggers `requestGps()`.
 */

"use client";

import { useState, useCallback } from "react";

export type GeoSource = "default" | "gps";

// Geolocation state exposed to buyer discovery screens.
interface GeoState {
  lat: number;
  lng: number;
  source: GeoSource;
  error: string | null;
  loading: boolean;
  requestGps: () => void;
  resetToDefault: () => void;
  /** Alias for `requestGps` kept for backwards compatibility. */
  retry: () => void;
}

export const GORAKHPUR_FALLBACK = { lat: 26.713254, lng: 83.330011 };

export function useGeolocation(): GeoState {
  const [state, setState] = useState<{
    lat: number;
    lng: number;
    source: GeoSource;
    error: string | null;
    loading: boolean;
  }>({
    lat: GORAKHPUR_FALLBACK.lat,
    lng: GORAKHPUR_FALLBACK.lng,
    source: "default",
    error: null,
    loading: false,
  });

  const requestGps = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setState({
        lat: GORAKHPUR_FALLBACK.lat,
        lng: GORAKHPUR_FALLBACK.lng,
        source: "default",
        error: "Location नहीं मिली — Gorakhpur दिखाया जा रहा है",
        loading: false,
      });
      return;
    }

    setState((prev) => ({ ...prev, loading: true, error: null }));

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setState({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          source: "gps",
          error: null,
          loading: false,
        });
      },
      () => {
        setState({
          lat: GORAKHPUR_FALLBACK.lat,
          lng: GORAKHPUR_FALLBACK.lng,
          source: "default",
          error: "Location नहीं मिली — Gorakhpur दिखाया जा रहा है",
          loading: false,
        });
      },
      { timeout: 10_000, maximumAge: 300_000, enableHighAccuracy: false },
    );
  }, []);

  const resetToDefault = useCallback(() => {
    setState({
      lat: GORAKHPUR_FALLBACK.lat,
      lng: GORAKHPUR_FALLBACK.lng,
      source: "default",
      error: null,
      loading: false,
    });
  }, []);

  return {
    lat: state.lat,
    lng: state.lng,
    source: state.source,
    error: state.error,
    loading: state.loading,
    requestGps,
    resetToDefault,
    retry: requestGps,
  };
}
