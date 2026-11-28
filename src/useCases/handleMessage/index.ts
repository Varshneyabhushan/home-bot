import { Logger } from "pino";
import { Thresholds } from "../../entities/command/decide";
import { HomeAssistant } from "../../integrations/HomeAssistant";
import { CommandJudge } from "../../integrations/Jev";
import { ChoiceService } from "../../services/choice";
import { execute } from "../shared/execute";
import { interpret } from "../shared/interpret";
import { Outcome } from "../shared/outcome";
import { parseInput } from "../shared/parseInput";
import { InvalidHandleMessageInputError } from "./errors";
import { schema } from "./schema";

export class HandleMessageUseCase {
   constructor(
      private readonly homeAssistant: HomeAssistant,
      private readonly judge: CommandJudge,
      private readonly choices: ChoiceService,
      private readonly entityIds: string[],
      private readonly thresholds: Thresholds,
      private readonly settleMs: number,
      private readonly logger: Logger,
   ) {}

   async execute(input: unknown): Promise<Outcome> {
      const { message } = parseInput(schema, input, InvalidHandleMessageInputError);
      const { decision, judgement, top, usage } = await interpret(message, {
         homeAssistant: this.homeAssistant,
         judge: this.judge,
         entityIds: this.entityIds,
         thresholds: this.thresholds,
      });
      // The record used to tune the thresholds.
      const { commands: _, ...flags } = judgement;
      this.logger.info(
         { message, flags, top, usage, decision: decision.kind },
         "message interpreted",
      );

      switch (decision.kind) {
         case "ignore":
            return decision;
         case "choose": {
            const choice = this.choices.offer(decision.options);
            return { ...decision, choiceId: choice.id };
         }
         case "run":
            return execute(decision.bound, this.homeAssistant, this.settleMs);
      }
   }
}
