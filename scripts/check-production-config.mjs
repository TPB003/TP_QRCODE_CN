#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { checkDeploymentConfig } from "../apps/api/src/production-config.ts";

const args = process.argv.slice(2);
const configIndex = args.indexOf("--config");
const environmentIndex = args.indexOf("--environment");
const configPath = configIndex >= 0 ? args[configIndex + 1] : undefined;
const environment = environmentIndex >= 0 ? args[environmentIndex + 1] : "production";

if (!configPath || !existsSync(configPath)) {
  console.error("production config is missing; pass --config <private-config>");
  process.exit(1);
}

try {
  checkDeploymentConfig(readFileSync(configPath, "utf8"), environment);
  console.log(`production config preflight passed (${environment})`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "production config preflight failed");
  process.exitCode = 1;
}
