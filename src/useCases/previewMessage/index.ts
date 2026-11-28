import { Thresholds } from "../../entities/command/decide";
import { HomeAssistant } from "../../integrations/HomeAssistant";
import { CommandJudge } from "../../integrations/Jev";
import { interpret, Interpretation } from "../shared/interpret";
import { parseInput } from "../shared/parseInput";
import { InvalidPreviewMessageInputError } from "./errors";
import { schema } from "./schema";

/** What a message would do. Reads only: no device is touched. */
export class PreviewMessageUseCase {
   constructor(
      private readonly homeAssistant: HomeAssistant,
      private readonly judge: CommandJudge,
      private readonly entityIds: string[],
      private readonly thresholds: Thresholds,
   ) {}

   execute(input: unknown): Promise<Interpretation> {
      const { message } = parseInput(schema, input, InvalidPreviewMessageInputError);
      return interpret(message, {
         homeAssistant: this.homeAssistant,
         judge: this.judge,
         entityIds: this.entityIds,
         thresholds: this.thresholds,
      });
   }
}
