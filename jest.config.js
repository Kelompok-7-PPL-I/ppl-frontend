/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  roots: ["<rootDir>/_tests"],
  testMatch: ["**/*.test.ts"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
  },
  transform: {
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        // Jalankan cepat: tidak type-check, JSX/ESM dari tsconfig Next.js dioverride
        diagnostics: false,
        tsconfig: {
          isolatedModules: true,
          module: "commonjs",
          moduleResolution: "node",
          target: "ES2019",
          jsx: "react-jsx",
          esModuleInterop: true,
          allowJs: true,
          resolveJsonModule: true,
          strict: false,
          skipLibCheck: true,
        },
      },
    ],
  },
  setupFilesAfterEnv: ["<rootDir>/_tests/support/silence-console.js"],
  reporters: ["default", "<rootDir>/_tests/support/table-reporter.js"],
  // Coverage (npm run test:coverage) — hanya file sumber yang diuji
  coverageProvider: "v8",
  collectCoverageFrom: [
    "app/api/addresses/route.ts",
    "app/api/admin/dashboard/route.ts",
    "app/api/admin/leaderboard/pengguna/route.ts",
    "app/api/admin/leaderboard/produk/route.ts",
    "app/api/admin/leaderboard/resep/route.ts",
    "app/api/auth/[...nextauth]/route.ts",
    "app/api/cart/route.ts",
    "app/api/cart/bulk/route.ts",
    "app/api/checkout/route.ts",
    "app/api/orders/route.ts",
    "app/api/orders/[id]/cancel/route.ts",
    "app/api/orders/[id]/status/route.ts",
    "app/api/profile/route.ts",
    "app/api/products/route.ts",
    "app/api/register/route.ts",
    "app/api/reset-password/route.ts",
    "app/api/reset-password/confirm/route.ts",
    "app/api/reviews/route.ts",
  ],
  coverageReporters: ["text", "html"],
  verbose: true, // tampilkan setiap test case (✓ nama tes + waktu) per file
  clearMocks: true,
  testTimeout: 15000,
};
