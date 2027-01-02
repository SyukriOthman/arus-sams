export const SCHOOL_LOGO_BUCKET = "school-logos";
export const SCHOOL_LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const SCHOOL_LOGO_ALLOWED_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
];

const SAFE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp"]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateSchoolLogoFile(file) {
  if (!file) {
    return { ok: false, error: "Please select an image file first." };
  }

  const mimeType = String(file.type || "").toLowerCase();
  if (!SCHOOL_LOGO_ALLOWED_TYPES.includes(mimeType)) {
    return {
      ok: false,
      error: "Invalid file type. Please upload a PNG, JPG, or WebP image.",
    };
  }

  if (typeof file.size !== "number" || file.size <= 0) {
    return { ok: false, error: "Selected image file is empty or unreadable." };
  }

  if (file.size > SCHOOL_LOGO_MAX_BYTES) {
    return { ok: false, error: "Image is too large. Maximum size is 2 MB." };
  }

  return { ok: true, error: null };
}

export function buildSchoolLogoPath(
  schoolId,
  fileName = "",
  timestamp = Date.now(),
) {
  const normalizedSchoolId = String(schoolId || "").trim();
  if (
    !normalizedSchoolId ||
    normalizedSchoolId.includes("/") ||
    normalizedSchoolId.includes("\\") ||
    normalizedSchoolId.includes("..")
  ) {
    throw new Error("A valid school ID is required to upload a school logo.");
  }

  const safeSchoolId = UUID_PATTERN.test(normalizedSchoolId)
    ? normalizedSchoolId.toLowerCase()
    : normalizedSchoolId;

  const rawExt = String(fileName || "")
    .split(".")
    .pop()
    ?.toLowerCase()
    .trim();
  const ext = rawExt && SAFE_EXTENSIONS.has(rawExt) ? rawExt : "png";

  return `${safeSchoolId}/logo-${timestamp}.${ext}`;
}

export function extractSchoolLogoStoragePath(logoUrl) {
  if (typeof logoUrl !== "string" || !logoUrl.trim()) return null;

  const marker = `/storage/v1/object/public/${SCHOOL_LOGO_BUCKET}/`;
  const idx = logoUrl.indexOf(marker);
  if (idx === -1) return null;

  const withoutQuery = logoUrl
    .slice(idx + marker.length)
    .split("?")[0]
    .replace(/^\/+/, "");
  if (!withoutQuery) return null;

  try {
    return decodeURIComponent(withoutQuery);
  } catch {
    return withoutQuery;
  }
}
