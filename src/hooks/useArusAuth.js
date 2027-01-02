import { useState, useEffect, useCallback } from "react";
import { supabase } from "../supabaseClient";

const STAFF_SELECT =
  "id, role, full_name, school_id, email, must_change_password";

export async function fetchMyTelegramOnboardingStatus() {
  try {
    const { data, error } = await supabase.rpc(
      "get_my_telegram_onboarding_status"
    );
    if (error || !data) return null;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return null;
    return {
      telegram_linked: Boolean(row.telegram_linked),
      telegram_link_token: row.telegram_link_token ?? null,
      otp_sent_at: row.otp_sent_at ?? null,
      alert_opt_in:
        typeof row.alert_opt_in === "boolean" ? row.alert_opt_in : true,
      telegram_username: row.telegram_username ?? null,
      telegram_chat_id_masked: row.telegram_chat_id_masked ?? null,
    };
  } catch {
    return null;
  }
}

function readSavedDemoSession() {
  if (typeof window === "undefined") return null;
  try {
    const saved = window.localStorage.getItem("demo_session");
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

function normalizeRole(userData) {
  if (!userData?.role) return null;
  return userData.role.toLowerCase().trim();
}

function getDefaultTabForRole(roleStr) {
  if (roleStr === "superadmin") return "super-dashboard";
  if (roleStr === "headmaster" || roleStr === "asset_teacher") return "asset-master-list";
  if (roleStr === "standard_teacher") return "school";
  return "web-audit";
}

export function useArusAuth(setCurrentTab) {
  const [initialSession] = useState(() => readSavedDemoSession());
  const [session, setSession] = useState(initialSession);
  const [userRole, setUserRole] = useState(() => normalizeRole(initialSession));
  const [userSchoolId, setUserSchoolId] = useState(() => initialSession?.school_id ?? null);
  const [isCritical, setIsCritical] = useState(false);
  const [authChecking, setAuthChecking] = useState(() =>
    Boolean(initialSession && initialSession.must_change_password === undefined)
  );

  const handleDemoLogin = useCallback(
    (userData) => {
      setSession(userData);
      localStorage.setItem("demo_session", JSON.stringify(userData));

      const roleStr = normalizeRole(userData);
      setUserRole(roleStr);
      setUserSchoolId(userData.school_id ?? null);

      if (userData?.must_change_password) {
        setCurrentTab("account-activation");
      } else {
        setCurrentTab(getDefaultTabForRole(roleStr));
      }
    },
    [setCurrentTab]
  );

  // Sync cached session against Supabase auth + latest public.staff flags on mount
  useEffect(() => {
    let ignore = false;

    const verifySession = async () => {
      try {
        const {
          data: { session: authSession },
        } = await supabase.auth.getSession();

        if (ignore) return;

        if (!authSession?.user?.id) {
          if (initialSession) {
            setSession(null);
            setUserRole(null);
            setUserSchoolId(null);
            localStorage.removeItem("demo_session");
          }
          return;
        }

        const { data: staffRow, error: staffError } = await supabase
          .from("staff")
          .select(STAFF_SELECT)
          .eq("id", authSession.user.id)
          .maybeSingle();

        if (ignore || staffError || !staffRow) return;

        let nextSession = staffRow;
        if (staffRow.must_change_password) {
          const tgStatus = await fetchMyTelegramOnboardingStatus();
          if (ignore) return;
          if (tgStatus) {
            nextSession = { ...staffRow, ...tgStatus };
          }
        }

        const roleStr = normalizeRole(nextSession);
        setSession(nextSession);
        setUserRole(roleStr);
        setUserSchoolId(nextSession.school_id ?? null);
        localStorage.setItem("demo_session", JSON.stringify(nextSession));

        if (nextSession.must_change_password) {
          setCurrentTab("account-activation");
        }
      } catch {
        // Keep existing cached session when offline
      } finally {
        if (!ignore) setAuthChecking(false);
      }
    };

    verifySession();

    return () => {
      ignore = true;
    };
  }, [initialSession, setCurrentTab]);

  useEffect(() => {
    const telemetryChannel = supabase
      .channel("public:water_data")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "water_data" },
        (payload) => setIsCritical(payload.new.is_critical)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(telemetryChannel);
    };
  }, []);

  const handleSignOut = useCallback(() => {
    supabase.auth.signOut({ scope: "local" }).catch(() => {});
    setSession(null);
    setUserRole(null);
    setUserSchoolId(null);
    localStorage.removeItem("demo_session");
  }, []);

  const handleSessionUpdate = useCallback((updatedFields) => {
    setSession((prev) => {
      const updatedSession = { ...prev, ...updatedFields };
      localStorage.setItem("demo_session", JSON.stringify(updatedSession));
      return updatedSession;
    });
  }, []);

  const handleActivationComplete = useCallback(() => {
    let roleStr = null;
    setSession((prev) => {
      const updatedSession = {
        ...prev,
        must_change_password: false,
        telegram_linked: true,
        telegram_link_token: null,
        otp_sent_at: null,
      };
      roleStr = normalizeRole(updatedSession);
      localStorage.setItem("demo_session", JSON.stringify(updatedSession));
      return updatedSession;
    });
    setCurrentTab(getDefaultTabForRole(roleStr));
  }, [setCurrentTab]);

  return {
    session,
    userRole,
    userSchoolId,
    isCritical,
    mustChangePassword: Boolean(session?.must_change_password),
    authChecking,
    handleDemoLogin,
    handleSignOut,
    handleSessionUpdate,
    handleActivationComplete,
  };
}