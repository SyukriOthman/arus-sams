import test from "node:test";
import assert from "node:assert/strict";
import {
  SCHOOL_LOGO_MAX_BYTES,
  validateSchoolLogoFile,
  buildSchoolLogoPath,
  extractSchoolLogoStoragePath,
} from "./schoolLogo.js";

test("validateSchoolLogoFile accepts valid PNG, JPG, and WebP within 2 MB", () => {
  assert.deepEqual(
    validateSchoolLogoFile({ type: "image/png", size: 1024 }),
    { ok: true, error: null },
  );
  assert.deepEqual(
    validateSchoolLogoFile({ type: "image/jpeg", size: SCHOOL_LOGO_MAX_BYTES }),
    { ok: true, error: null },
  );
  assert.deepEqual(
    validateSchoolLogoFile({ type: "image/webp", size: 512000 }),
    { ok: true, error: null },
  );
});

test("validateSchoolLogoFile rejects missing, unsupported, empty, or oversized files", () => {
  assert.equal(validateSchoolLogoFile(null).ok, false);
  assert.equal(
    validateSchoolLogoFile({ type: "image/gif", size: 1000 }).ok,
    false,
  );
  assert.equal(
    validateSchoolLogoFile({ type: "application/pdf", size: 1000 }).ok,
    false,
  );
  assert.equal(
    validateSchoolLogoFile({ type: "image/png", size: 0 }).ok,
    false,
  );
  assert.equal(
    validateSchoolLogoFile({
      type: "image/png",
      size: SCHOOL_LOGO_MAX_BYTES + 1,
    }).ok,
    false,
  );
});

test("buildSchoolLogoPath scopes path under schoolId with sanitized extension", () => {
  assert.equal(
    buildSchoolLogoPath("school-123", "crest.JPG", 1700000000000),
    "school-123/logo-1700000000000.jpg",
  );
  assert.equal(
    buildSchoolLogoPath(
      "550E8400-E29B-41D4-A716-446655440000",
      "crest.png",
      1700000000000,
    ),
    "550e8400-e29b-41d4-a716-446655440000/logo-1700000000000.png",
  );
  assert.equal(
    buildSchoolLogoPath("YBA1346", "logo.svg", 1700000000000),
    "YBA1346/logo-1700000000000.png",
  );
  assert.equal(
    buildSchoolLogoPath("school-123", "badge.webp", 1700000000000),
    "school-123/logo-1700000000000.webp",
  );
  const samplePath = buildSchoolLogoPath(
    "school-123",
    "crest.png",
    1700000000000,
  );
  assert.equal(samplePath.startsWith("/"), false);
  assert.equal(samplePath.startsWith("school-logos/"), false);
  assert.throws(() => buildSchoolLogoPath("", "logo.png", 1));
  assert.throws(() => buildSchoolLogoPath("../escape", "logo.png", 1));
  assert.throws(() => buildSchoolLogoPath("a/b", "logo.png", 1));
  assert.throws(() => buildSchoolLogoPath("a\\b", "logo.png", 1));
  assert.throws(() => buildSchoolLogoPath("school-logos/a", "logo.png", 1));
});

test("extractSchoolLogoStoragePath parses public school-logos URLs cleanly", () => {
  assert.equal(
    extractSchoolLogoStoragePath(
      "https://example.supabase.co/storage/v1/object/public/school-logos/school-123/logo-1.png?v=2",
    ),
    "school-123/logo-1.png",
  );
  assert.equal(
    extractSchoolLogoStoragePath(
      "https://example.supabase.co/storage/v1/object/public/school-logos//school-123/logo-1.png",
    ),
    "school-123/logo-1.png",
  );
  assert.equal(
    extractSchoolLogoStoragePath(
      "https://example.supabase.co/storage/v1/object/public/avatar/u-1.png",
    ),
    null,
  );
  assert.equal(extractSchoolLogoStoragePath(""), null);
  assert.equal(extractSchoolLogoStoragePath(null), null);
});
