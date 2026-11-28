import { BoundCommand } from "../../entities/command";
import { Execution } from "./execute";

export type Outcome =
   | Execution
   | { kind: "choose"; choiceId: string; note: string; options: BoundCommand[] }
   | { kind: "ignore"; reason: "not-a-command" | "deferred" | "negated" };
