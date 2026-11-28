import { describeCommand } from "../../entities/command";
import { Decision } from "../../entities/command/decide";
import { PreviewMessageUseCase } from "../../useCases/previewMessage";

function summarise(decision: Decision): string {
   switch (decision.kind) {
      case "run": {
         const { reads } = decision.bound.command;
         return reads
            ? `REPORT  ${reads.map((id) => id.split(".")[1]).join(", ")}`
            : `RUN     ${describeCommand(decision.bound)}`;
      }
      case "choose":
         return `BUTTONS ${decision.note} [${decision.options.map(describeCommand).join(" | ")}]`;
      case "ignore":
         return `IGNORE  ${decision.reason}`;
   }
}

/** Dry run: says what each message would do. */
export async function previewMessages(
   messages: string[],
   preview: PreviewMessageUseCase,
   print: (line: string) => void,
): Promise<void> {
   let cost = 0;
   for (const message of messages) {
      const { decision, judgement, top, usage } = await preview.execute({ message });
      cost += usage.cost ?? 0;
      const percent = (value: number) => value.toFixed(2);
      print(`\n> ${message}`);
      print(`  ${summarise(decision)}`);
      print(
         `  command ${percent(judgement.isCommand)}  later ${percent(judgement.isDeferred)}` +
            `  not ${percent(judgement.isNegated)}  device ${percent(judgement.namesDevice)}  multiple ${percent(judgement.isMultiple)}` +
            `  | ${usage.latencyMs} ms, ${usage.inputTokens} tokens`,
      );
      print(
         `  ${top
            .slice(0, 3)
            .map(({ id, probability }) => `${id.split(".")[1]}=${percent(probability)}`)
            .join("  ")}`,
      );
   }
   print(`\n${messages.length} messages, cost $${cost.toFixed(6)}`);
}
