export { HomeAssistantError } from "../shared/errors";

export class InvalidChooseOptionInputError extends Error {}

export class ChoiceExpiredError extends Error {
   constructor() {
      super("That choice has expired. Send the command again.");
   }
}
