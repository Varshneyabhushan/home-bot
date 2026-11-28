import { Logger } from "pino";
import { describeCommand } from "../../entities/command";
import { valueOptions } from "../../entities/command/decide";
import { HomeAssistant } from "../../integrations/HomeAssistant";
import { ChoiceService } from "../../services/choice";
import { execute } from "../shared/execute";
import { Outcome } from "../shared/outcome";
import { parseInput } from "../shared/parseInput";
import { ChoiceExpiredError, InvalidChooseOptionInputError } from "./errors";
import { schema } from "./schema";

/** Runs the option the user picked. No model is asked: the option already says what to do. */
export class ChooseOptionUseCase {
   constructor(
      private readonly homeAssistant: HomeAssistant,
      private readonly choices: ChoiceService,
      private readonly settleMs: number,
      private readonly logger: Logger,
   ) {}

   async execute(input: unknown): Promise<Outcome> {
      const { choiceId, index } = parseInput(schema, input, InvalidChooseOptionInputError);
      const bound = this.choices.claim(choiceId)?.options[index];
      if (!bound) throw new ChoiceExpiredError();
      this.logger.info({ picked: describeCommand(bound) }, "option picked");

      if (bound.command.number && bound.value === undefined) {
         const options = valueOptions(bound.command);
         const choice = this.choices.offer(options);
         return { kind: "choose", choiceId: choice.id, note: "What value?", options };
      }
      return execute(bound, this.homeAssistant, this.settleMs);
   }
}
