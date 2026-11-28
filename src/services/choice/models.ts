import { Choice } from "../../entities/command/choice";

export interface ChoiceRepository {
   save(choice: Choice): void;
   /** Returns and removes in one step, so a double tap can't run a command twice. */
   take(id: string): Choice | undefined;
   removeExpired(now: number): void;
}
