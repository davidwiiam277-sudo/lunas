
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/client";

type AuthStatus = "loading" | "ready" | "error";

interface OrganizerAuthState {
  status: AuthStatus;
  user: User | null;
  error: string | null;
}

const bootstrapPromises = new WeakMap<object, Promise<User>>();

async function ensureOrganizerSession(
  supabase: ReturnType<typeof createClient>
): Promise<User> {
  const key = supabase as object;
  const existingPromise = bootstrapPromises.get(key);

  if (existingPromise) return existingPromise;

  const promise = (async (): Promise<User> => {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) throw sessionError;

    if (session) {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if (error) throw error;

      if (!user) {
        throw new Error("Sesi ditemukan, tetapi pengguna tidak valid.");
      }

      return user;
    }

    const {
      data: { user },
      error,
    } = await supabase.auth.signInAnonymously();

    if (error) throw error;

    if (!user) {
      throw new Error("Supabase tidak mengembalikan pengguna Anonymous.");
    }

    return user;
  })();

  bootstrapPromises.set(key, promise);

  const cleanup = () => {
    if (bootstrapPromises.get(key) === promise) {
      bootstrapPromises.delete(key);
    }
  };

  void promise.then(cleanup, cleanup);

  return promise;
}

export function useOrganizerAuth() {
  const supabase = useMemo(() => createClient(), []);
  const [retryCount, setRetryCount] = useState(0);

  const [state, setState] = useState<OrganizerAuthState>({
    status: "loading",
    user: null,
    error: null,
  });

  useEffect(() => {
    let active = true;
    let signedOut = false;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (session?.user) {
        signedOut = false;

        setState({
          status: "ready",
          user: session.user,
          error: null,
        });

        return;
      }

      if (event === "SIGNED_OUT") {
        signedOut = true;

        setState({
          status: "loading",
          user: null,
          error: null,
        });

        // Jalankan ulang bootstrap untuk membuat Guest baru.
        setRetryCount((current) => current + 1);
      }
    });

    void ensureOrganizerSession(supabase)
      .then((user) => {
        if (!active || signedOut) return;

        setState({
          status: "ready",
          user,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (!active || signedOut) return;

        setState({
          status: "error",
          user: null,
          error:
            error instanceof Error
              ? error.message
              : "Gagal menyiapkan sesi Organizer.",
        });
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase, retryCount]);

  const retry = useCallback(() => {
    setState({
      status: "loading",
      user: null,
      error: null,
    });

    setRetryCount((current) => current + 1);
  }, []);

  const user = state.user;
  const isAnonymous = Boolean(user?.is_anonymous);

  const identityProviders =
    user?.identities?.map((identity) => identity.provider) ?? [];

  const appProviders = Array.isArray(user?.app_metadata?.providers)
    ? user.app_metadata.providers
    : [];

  const isGoogleAuthenticated = Boolean(
    (!isAnonymous && user?.email_confirmed_at && identityProviders.includes("email")) || identityProviders.includes("google") ||
      user?.app_metadata?.provider === "google" ||
      appProviders.includes("google")
  );

  const metadata = user?.user_metadata ?? {};

  const displayName =
    (typeof metadata.lunas_name==="string" && metadata.lunas_name.trim().slice(0,32)) || (typeof metadata.full_name === "string" && metadata.full_name) ||
    (typeof metadata.name === "string" && metadata.name) ||
    user?.email?.split("@")[0]||"Pengguna LUNAS";

  const email = user?.email ?? "";

  return {
    status: state.status,
    user,
    error: state.error,
    retry,
    isAnonymous,
    isGoogleAuthenticated,
    hasOrganizerSession: state.status === "ready" && user !== null,
    displayName,
    email,
  };
}

