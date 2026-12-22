import { useEffect, useState } from "react";
import type { AlarmSound } from "./tasky-types";

let activeAudioCtx: AudioContext | null = null;
let stopLoopFn: (() => void) | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!activeAudioCtx) {
    activeAudioCtx = new Ctx();
  }
  if (activeAudioCtx.state === "suspended") {
    void activeAudioCtx.resume();
  }
  return activeAudioCtx;
}

function playSinglePattern(sound: AlarmSound) {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const scheduleTone = (freq: number, offset: number, duration: number, type: OscillatorType, gainVal: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + offset);
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + duration + 0.02);
  };

  if (sound === "bell") {
    scheduleTone(880, 0, 0.55, "sine", 0.22);
    scheduleTone(1320, 0.16, 0.65, "sine", 0.16);
    scheduleTone(1760, 0.34, 0.8, "triangle", 0.08);
  } else if (sound === "pulse") {
    for (let i = 0; i < 3; i++) {
      scheduleTone(980, i * 0.24, 0.16, "square", 0.11);
      scheduleTone(1240, i * 0.24 + 0.08, 0.1, "sine", 0.12);
    }
  } else {
    // Cristal iOS chime
    scheduleTone(587.33, 0, 0.35, "sine", 0.18);
    scheduleTone(880, 0.12, 0.42, "sine", 0.18);
    scheduleTone(1174.66, 0.24, 0.6, "sine", 0.14);
  }
}

export function playAlarmSound(sound: AlarmSound, loop = false): () => void {
  stopActiveAlarm();
  playSinglePattern(sound);
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(loop ? [300, 150, 300, 150, 500] : [180, 80, 180]);
    } catch {
      // Vibration optional
    }
  }

  if (!loop) {
    return () => {};
  }

  const intervalId = window.setInterval(() => {
    playSinglePattern(sound);
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate([260, 120, 260]);
      } catch {
        // Ignore
      }
    }
  }, 2400);

  const stop = () => {
    window.clearInterval(intervalId);
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate(0);
      } catch {
        // Ignore
      }
    }
    if (stopLoopFn === stop) stopLoopFn = null;
  };
  stopLoopFn = stop;
  return stop;
}

export function stopActiveAlarm() {
  if (stopLoopFn) {
    stopLoopFn();
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "granted") return "granted";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function showTaskNotification(title: string, body: string): Promise<void> {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === "function") {
        await reg.showNotification(title, {
          body,
          icon: "/pwa-192x192.png",
          badge: "/pwa-192x192.png",
          tag: `tasky-${title}`,
          requireInteraction: true,
        });
        return;
      }
    }
    new Notification(title, {
      body,
      icon: "/pwa-192x192.png",
    });
  } catch {
    // Notification blocked or unavailable
  }
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handlePrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handlePrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handlePrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  return isOnline;
}
