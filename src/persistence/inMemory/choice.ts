import { Choice } from "../../entities/command/choice";
import { ChoiceRepository } from "../../services/choice/models";

/** Memory only: after a restart old buttons say they expired, which is the safe outcome. */
export class InMemoryChoiceRepository implements ChoiceRepository {
   private readonly choices = new Map<string, Choice>();

   save(choice: Choice): void {
      this.choices.set(choice.id, choice);
   }

   take(id: string): Choice | undefined {
      const choice = this.choices.get(id);
      this.choices.delete(id);
      return choice;
   }

   removeExpired(now: number): void {
      for (const [id, choice] of this.choices) {
         if (choice.expiresAt <= now) this.choices.delete(id);
      }
   }
}
