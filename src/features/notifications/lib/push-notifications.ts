
"use client";

const SUBSCRIPTION_API = "/api/notifications/subscription";

function getPublicKey(): string {
    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

    if (!key) {
        throw new Error("Konfigurasi notifikasi belum tersedia.");
    }

    return key;
}

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
    const padding = "=".repeat((4 - (value.length % 4)) % 4);
    const base64 = (value + padding)
        .replace(/-/g, "+")
        .replace(/_/g, "/");

    const raw = window.atob(base64);
    const bytes = new Uint8Array(new ArrayBuffer(raw.length));

    for (let index = 0; index < raw.length; index++) {
        bytes[index] = raw.charCodeAt(index);
    }

    return bytes;
}

async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
    if (!("serviceWorker" in navigator)) {
        throw new Error("Browser tidak mendukung Service Worker.");
    }

    return navigator.serviceWorker.register("/sw.js");
}

export async function enablePushNotifications(): Promise<void> {
    if (
        !("Notification" in window) ||
        !("PushManager" in window)
    ) {
        throw new Error("Browser tidak mendukung Web Push.");
    }

    if (Notification.permission === "denied") {
        throw new Error(
            "Izin notifikasi diblokir. Ubah izin situs melalui pengaturan browser.",
        );
    }

    const permission = await Notification.requestPermission();

    if (permission !== "granted") {
        throw new Error("Izin notifikasi belum diberikan.");
    }

    const registration = await registerServiceWorker();

    const existingSubscription =
        await registration.pushManager.getSubscription();

    const subscription =
        existingSubscription ??
        await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: decodeBase64Url(getPublicKey()),
        });

    const response = await fetch(SUBSCRIPTION_API, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(subscription.toJSON()),
    });

    if (!response.ok) {
        throw new Error(
            "Subscription gagal disimpan ke server.",
        );
    }
}

export async function disablePushNotifications(): Promise<void> {
    if (!("serviceWorker" in navigator)) {
        return;
    }

    const registration =
        await navigator.serviceWorker.getRegistration("/");

    if (!registration) {
        return;
    }

    const subscription =
        await registration.pushManager.getSubscription();

    if (!subscription) {
        return;
    }

    const response = await fetch(SUBSCRIPTION_API, {
        method: "DELETE",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            endpoint: subscription.endpoint,
        }),
    });

    if (!response.ok) {
        throw new Error(
            "Subscription gagal dihapus dari server.",
        );
    }

    await subscription.unsubscribe();
}

export async function getPushNotificationStatus(): Promise<boolean> {
    if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window) ||
        Notification.permission !== "granted"
    ) {
        return false;
    }

    const registration =
        await navigator.serviceWorker.getRegistration("/");

    if (!registration) {
        return false;
    }

    const subscription =
        await registration.pushManager.getSubscription();

    return Boolean(subscription);
}
