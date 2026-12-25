'use client';
import { useState, useEffect, useRef } from 'react';
import { useLangStore } from '@/stores/langStore';

export function OfflineBanner() {
    const { lang } = useLangStore();
    const [showBanner, setShowBanner] = useState(false);
    const timerRef = useRef<number | null>(null);

    useEffect(() => {
        const clearTimer = () => {
            if (timerRef.current !== null) {
                window.clearTimeout(timerRef.current);
                timerRef.current = null;
            }
        };

        const handleOnline = () => {
            clearTimer();
            setShowBanner(false);
        };

        const handleOffline = () => {
            clearTimer();
            timerRef.current = window.setTimeout(() => setShowBanner(true), 3000);
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        if (!navigator.onLine) {
            handleOffline();
        }

        return () => {
            clearTimer();
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    if (!showBanner) return null;

    const message = lang === 'hi'
        ? 'इंटरनेट नहीं है — पुरानी जानकारी दिखाई जा रही है'
        : 'No internet — showing cached data';

    return (
        <div className="fixed bottom-0 left-0 right-0 z-toast bg-error text-white text-center py-2 text-label-sm animate-slide-in-up">
            {message}
        </div>
    );
}