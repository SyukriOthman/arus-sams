// Expo inlines EXPO_PUBLIC_* variables from .env at build time.
declare const process: {
  env: {
    EXPO_PUBLIC_SUPABASE_URL?: string;
    EXPO_PUBLIC_SUPABASE_ANON_KEY?: string;
    EXPO_PUBLIC_WEB_URL?: string;
    [key: string]: string | undefined;
  };
};
