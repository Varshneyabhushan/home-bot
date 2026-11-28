import { readFileSync } from "fs";
import * as path from "path";
import { z } from "zod";

const probability = (fallback: number) => z.coerce.number().min(0).max(1).default(fallback);

const environment = z.object({
   HA_URL: z.url().default("http://127.0.0.1:8123"),
   HA_ENTITIES: z
      .string()
      .min(1)
      .transform((list) => list.split(",").map((id) => id.trim()))
      .pipe(z.array(z.string().regex(/^[a-z_]+\.[a-z0-9_]+$/))),
   SECRETS_DIR: z.string().default("/run/secrets/home-bot"),
   JEV_MODEL: z.string().default("typesafe/jev-1.14"),
   DISCORD_CHANNEL_ID: z.string().regex(/^\d+$/),
   DISCORD_USER_ID: z.string().regex(/^\d+$/),
   LOG_LEVEL: z.string().default("info"),
   IGNORE_BELOW: probability(0.3),
   COMMAND_AT_LEAST: probability(0.7),
   RUN_AT_LEAST: probability(0.7),
   RUN_MARGIN: probability(0.25),
   FLAG_AT_LEAST: probability(0.5),
   SUGGEST_AT_LEAST: probability(0.05),
   MAX_SUGGESTIONS: z.coerce.number().int().min(1).max(4).default(4),
   CHOICE_MINUTES: z.coerce.number().positive().default(5),
   SETTLE_MS: z.coerce.number().int().min(0).default(2000),
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
   const values = environment.parse(env);
   // Secrets are files, not variables, so `docker inspect` doesn't show them.
   const secret = (name: string) =>
      readFileSync(path.join(values.SECRETS_DIR, name), "utf-8").trim();

   return {
      homeAssistant: {
         url: values.HA_URL,
         token: secret("ha-token"),
         entityIds: values.HA_ENTITIES,
      },
      jev: { apiKey: secret("jev-key"), model: values.JEV_MODEL },
      discord: {
         channelId: values.DISCORD_CHANNEL_ID,
         userId: values.DISCORD_USER_ID,
         /** Read when needed: a preview run has no use for it. */
         token: () => secret("discord-token"),
      },
      thresholds: {
         ignoreBelow: values.IGNORE_BELOW,
         commandAtLeast: values.COMMAND_AT_LEAST,
         runAtLeast: values.RUN_AT_LEAST,
         runMargin: values.RUN_MARGIN,
         flagAtLeast: values.FLAG_AT_LEAST,
         suggestAtLeast: values.SUGGEST_AT_LEAST,
         maxSuggestions: values.MAX_SUGGESTIONS,
      },
      choiceLifetimeMs: values.CHOICE_MINUTES * 60_000,
      settleMs: values.SETTLE_MS,
      logLevel: values.LOG_LEVEL,
   };
}
