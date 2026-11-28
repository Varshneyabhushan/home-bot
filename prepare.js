// Git hooks are a developer convenience: skip them in CI and in production
// installs (`npm ci --omit=dev` in Docker), where husky isn't installed.
const isProduction = process.env.NODE_ENV === "production";
const isCi = process.env.CI !== undefined;

if (!isCi && !isProduction) {
   require("child_process").execSync("npx husky", { stdio: "inherit" });
}
