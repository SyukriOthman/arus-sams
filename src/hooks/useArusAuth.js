import { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";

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

  const handleDemoLogin = (userData) => {
    setSession(userData);
    localStorage.setItem("demo_session", JSON.stringify(userData));

    const roleStr = normalizeRole(userData);
    setUserRole(roleStr);
    setUserSchoolId(userData.school_id ?? null);

    setCurrentTab(getDefaultTabForRole(roleStr));
  };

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

  const handleSignOut = () => {
    setSession(null);
    setUserRole(null);
    setUserSchoolId(null);
    localStorage.removeItem("demo_session");
  };

  const handleSessionUpdate = (updatedFields) => {
    setSession((prev) => {
      const updatedSession = { ...prev, ...updatedFields };
      localStorage.setItem("demo_session", JSON.stringify(updatedSession));
      return updatedSession;
    });
  };

  return {
    session,
    userRole,
    userSchoolId,
    isCritical,
    handleDemoLogin,
    handleSignOut,
    handleSessionUpdate,
  };
}