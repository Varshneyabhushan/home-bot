/** Composition root of the dry run: `node dist/preview.js "turn off the light" ...` */
import { previewMessages } from "./adapters/cli";
import { loadConfig } from "./config";
import { HomeAssistantClient } from "./integrations/HomeAssistant";
import { OpenRouterJev } from "./integrations/Jev";
import { PreviewMessageUseCase } from "./useCases/previewMessage";

async function main() {
   const config = loadConfig();
   const { url, token, entityIds } = config.homeAssistant;
   const preview = new PreviewMessageUseCase(
      new HomeAssistantClient(url, token),
      new OpenRouterJev(config.jev.apiKey, config.jev.model),
      entityIds,
      config.thresholds,
   );
   await previewMessages(process.argv.slice(2), preview, console.log);
}

main().catch((error) => {
   console.error(error.message);
   process.exit(1);
});
