export const testEnvironment = {
  DATABASE_URL: "file:./e2e.db",
  UPLOAD_DIR: "storage/e2e-uploads",
  NEXT_DIST_DIR: ".next-e2e",
  NEXTAUTH_URL: "http://127.0.0.1:3100",
  NEXTAUTH_SECRET:
    "isolated-playwright-test-secret-never-use-in-production-2026",
  SEED_ADMIN_EMAIL: "admin@apttrac.local",
  SEED_ADMIN_PASSWORD: "AptTraCE2E!2026",
};
