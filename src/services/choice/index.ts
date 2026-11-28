import { randomUUID } from "crypto";
import { BoundCommand } from "../../entities/command";
import { Choice } from "../../entities/command/choice";
import { ChoiceRepository } from "./models";

export class ChoiceService {
   constructor(
      private readonly repository: ChoiceRepository,
      private readonly lifetimeMs: number,
      private readonly now: () => number = Date.now,
   ) {}

   offer(options: BoundCommand[]): Choice {
      this.repository.removeExpired(this.now());
      const choice = { id: randomUUID(), options, expiresAt: this.now() + this.lifetimeMs };
      this.repository.save(choice);
      return choice;
   }

   /** A choice can be used once. Undefined when it is unknown, used or expired. */
   claim(id: string): Choice | undefined {
      const choice = this.repository.take(id);
      return choice && choice.expiresAt > this.now() ? choice : undefined;
   }
}
