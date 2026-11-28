import { ChoiceService } from "../../services/choice";
import { parseInput } from "../shared/parseInput";
import { InvalidCancelChoiceInputError } from "./errors";
import { schema } from "./schema";

export class CancelChoiceUseCase {
   constructor(private readonly choices: ChoiceService) {}

   execute(input: unknown): void {
      const { choiceId } = parseInput(schema, input, InvalidCancelChoiceInputError);
      this.choices.claim(choiceId);
   }
}
