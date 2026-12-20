/**
 * Jest configuration aligned to the repository's `_tests_` folder structure.
 * Keeps `unit` and `integration` as named projects so `npm run test:unit` runs fast
 * without requiring a live Postgres/HTTP server.
 */

import type { Config } from "jest";

const sharedTransform: Config["transform"] = {
  "^.+\\.tsx?$": [
    "ts-jest",
    { tsconfig: { paths: { "@/*": ["./src/*"] } } },
  ],
};

const sharedModuleMapper = { "^@/(.*)$": "<rootDir>/src/$1" };

const config: Config = {
  testEnvironment: "node",
  transform: sharedTransform,
  moduleNameMapper: sharedModuleMapper,
  projects: [
    {
      displayName: "unit",
      testEnvironment: "node",
      transform: sharedTransform,
      moduleNameMapper: sharedModuleMapper,
      testMatch: ["<rootDir>/_tests_/unit/**/*.test.ts"],
    },
    {
      displayName: "integration",
      testEnvironment: "node",
      transform: sharedTransform,
      moduleNameMapper: sharedModuleMapper,
      testMatch: ["<rootDir>/_tests_/integration/**/*.test.ts"],
    },
    {
      displayName: "security",
      testEnvironment: "node",
      transform: sharedTransform,
      moduleNameMapper: sharedModuleMapper,
      testMatch: ["<rootDir>/_tests_/security/**/*.test.ts"],
    },
  ],
};

export default config;
