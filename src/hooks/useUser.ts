import md5 from "md5";
import { useCallback, useEffect, useState } from "react";

export interface User {
  nickname: string;
  email: string;
  website?: string;
  avatar: string;
  isAdmin: boolean;
}

const GUEST_USER_STORAGE_KEY = "guest_user";

const buildGuestAvatar = (email: string) => {
  const emailHash = md5(email.trim().toLowerCase());
  return `https://cravatar.cn/avatar/${emailHash}?d=identicon&s=160`;
};

interface CachedAuthState {
  resolved: boolean;
  user: User | null;
}

let cachedAuth: CachedAuthState = { resolved: false, user: null };
let inflightCheck: Promise<User | null> | null = null;

function readGuestFromStorage(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const storedGuest = localStorage.getItem(GUEST_USER_STORAGE_KEY);
    if (!storedGuest) return null;
    const guestUser = JSON.parse(storedGuest) as User;
    const normalizedGuest: User = {
      ...guestUser,
      avatar: buildGuestAvatar(guestUser.email),
      isAdmin: false,
    };
    localStorage.setItem(
      GUEST_USER_STORAGE_KEY,
      JSON.stringify(normalizedGuest),
    );
    return normalizedGuest;
  } catch {
    return null;
  }
}

async function resolveCurrentUser(force = false): Promise<User | null> {
  if (!force && cachedAuth.resolved) {
    return cachedAuth.user;
  }

  if (!force && inflightCheck) {
    return inflightCheck;
  }

  inflightCheck = (async () => {
    try {
      const response = await fetch("/api/me");
      const data = await response.json();

      if (response.ok && data.isLoggedIn) {
        const adminUser: User = {
          nickname: data.nickname,
          email: data.email,
          website: data.website,
          avatar: data.avatar,
          isAdmin: true,
        };
        cachedAuth = { resolved: true, user: adminUser };
        return adminUser;
      }

      const guest = readGuestFromStorage();
      cachedAuth = { resolved: true, user: guest };
      return guest;
    } catch (error) {
      console.error("Error checking user status:", error);
      const guest = readGuestFromStorage();
      cachedAuth = { resolved: true, user: guest };
      return guest;
    } finally {
      inflightCheck = null;
    }
  })();

  return inflightCheck;
}

export const useUser = (options: { enabled?: boolean } = {}) => {
  const { enabled = true } = options;
  const [user, setUser] = useState<User | null>(
    cachedAuth.resolved ? cachedAuth.user : null,
  );
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(
    cachedAuth.resolved ? Boolean(cachedAuth.user) : false,
  );
  const [isLoading, setIsLoading] = useState<boolean>(
    enabled ? !cachedAuth.resolved : false,
  );

  const checkUserStatus = useCallback(async (force = false) => {
    setIsLoading(true);
    const resolved = await resolveCurrentUser(force);
    setUser(resolved);
    setIsLoggedIn(Boolean(resolved));
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let active = true;

    void resolveCurrentUser(false).then((resolved) => {
      if (!active) return;
      setUser(resolved);
      setIsLoggedIn(Boolean(resolved));
      setIsLoading(false);
    });

    return () => {
      active = false;
    };
  }, [enabled]);

  const saveGuestUser = (userInfo: {
    nickname: string;
    email: string;
    website?: string;
  }) => {
    const avatar = buildGuestAvatar(userInfo.email);

    const guestData: User = {
      ...userInfo,
      avatar,
      isAdmin: false,
    };

    localStorage.setItem(GUEST_USER_STORAGE_KEY, JSON.stringify(guestData));
    cachedAuth = { resolved: true, user: guestData };
    setUser(guestData);
    setIsLoggedIn(true);
  };

  const logout = useCallback(async () => {
    await fetch("/api/logout", { method: "POST" });
    localStorage.removeItem(GUEST_USER_STORAGE_KEY);
    cachedAuth = { resolved: true, user: null };
    setUser(null);
    setIsLoggedIn(false);
  }, []);

  return {
    user,
    isLoggedIn,
    isLoading,
    checkUserStatus,
    saveGuestUser,
    logout,
  };
};
