import pino from "pino";
import { DiscordAdapter } from "./adapters/discord";
import { loadConfig } from "./config";
import { HomeAssistantClient } from "./integrations/HomeAssistant";
import { OpenRouterJev } from "./integrations/Jev";
import { InMemoryChoiceRepository } from "./persistence/inMemory/choice";
import { ChoiceService } from "./services/choice";
import { CancelChoiceUseCase } from "./useCases/cancelChoice";
import { ChooseOptionUseCase } from "./useCases/chooseOption";
import { HandleMessageUseCase } from "./useCases/handleMessage";
import { isNetworkError } from "./utils/networkErrors";

async function main() {
   const config = loadConfig();
   const logger = pino({ level: config.logLevel });

   // A network blip must not take the bot down: discord.js reconnects by itself, but an
   // abandoned gateway socket can still throw (see isNetworkError). Anything else is a bug,
   // so the process ends and Docker starts it again.
   process.on("uncaughtException", (error) => {
      if (isNetworkError(error)) {
         logger.warn({ error }, "a dropped connection nobody was listening to; carrying on");
         return;
      }
      logger.fatal({ error }, "crashed");
      process.exit(1);
   });

   const { url, token, entityIds } = config.homeAssistant;
   const homeAssistant = new HomeAssistantClient(url, token);
   const judge = new OpenRouterJev(config.jev.apiKey, config.jev.model);
   const choices = new ChoiceService(new InMemoryChoiceRepository(), config.choiceLifetimeMs);

   const discord = new DiscordAdapter(
      { ...config.discord, token: config.discord.token() },
      new HandleMessageUseCase(
         homeAssistant,
         judge,
         choices,
         entityIds,
         config.thresholds,
         config.settleMs,
         logger,
      ),
      new ChooseOptionUseCase(homeAssistant, choices, config.settleMs, logger),
      new CancelChoiceUseCase(choices),
      logger,
   );
   await discord.start();

   for (const signal of ["SIGINT", "SIGTERM"] as const) {
      process.once(signal, () => void discord.stop().then(() => process.exit(0)));
   }
}

main().catch((error) => {
   console.error(error);
   process.exit(1);
});
