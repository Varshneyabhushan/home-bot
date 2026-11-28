import { z } from "zod";
import { Command } from "../../entities/command";
import { Judgement } from "../../entities/command/decide";
import { Device } from "../../entities/device";
import { JevError } from "./errors";

export interface JudgeResult {
   judgement: Judgement;
   usage: { inputTokens: number; cost?: number; latencyMs: number };
}

export interface CommandJudge {
   judge(message: string, devices: Device[], commands: Command[]): Promise<JudgeResult>;
}

const noul = z.object({ type: z.literal("noul"), noul: z.number() });
const responseSchema = z.object({
   answers: z.object({
      is_command: noul,
      is_deferred: noul,
      is_negated: noul,
      is_multiple: noul,
      names_device: noul,
      command: z.object({
         type: z.literal("choice"),
         probabilities: z.record(z.string(), z.number()),
      }),
   }),
   usage: z.object({ input_tokens: z.number(), cost: z.number().optional() }),
});

function describeDevice(device: Device): string {
   const also = device.aliases.length ? `, also called ${device.aliases.join(", ")}` : "";
   const room = device.room ? `, in the ${device.room}` : "";
   return `${device.name} (${device.domain.replace("_", " ")}${also}${room})`;
}

/** Choices go out under neutral labels: entity ids carry hardware details and aren't needed. */
const label = (index: number) => `c${index + 1}`;

/** One request, all questions: they are answered in parallel against the same state. */
export function buildRequest(
   model: string,
   message: string,
   devices: Device[],
   commands: Command[],
) {
   const described = new Map(devices.map((device) => [device.entityId, describeDevice(device)]));
   const yesNo = (instructions: string) => ({ type: "noul", instructions });
   return {
      model,
      // Device states stay home: only the message and the devices' names are sent.
      state: { message, devices: [...described.values()] },
      questions: {
         is_command: yesNo(
            "Is the message asking to control or check the listed home devices, or one of their " +
               "settings such as temperature, mode, fan speed, brightness, colour or volume? " +
               "Asking which devices there are, or where they are, counts.",
         ),
         is_deferred: yesNo(
            "Does the message ask for something to happen later, after a delay, at a set time, " +
               "on a schedule, or only if a condition is met, instead of right now?",
         ),
         is_negated: yesNo(
            "Does the message tell you NOT to do something, such as 'do not turn on the AC'? " +
               "A plain request to turn something off or stop it is not this.",
         ),
         is_multiple: yesNo(
            "Does the message ask for two or more separate actions? " +
               "One action on one group of speakers is a single action.",
         ),
         names_device: yesNo(
            "Does the message say which device or kind of device it is about, such as 'the lamp', " +
               "'the AC' or 'the speaker'? Words like 'it', or no mention at all, do not count.",
         ),
         command: {
            type: "choice",
            instructions: "Which single command does the message ask for?",
            criteria: Object.fromEntries(
               commands.map((command, index) => [
                  label(index),
                  described.has(command.entityId)
                     ? `${described.get(command.entityId)}: ${command.label}`
                     : command.label,
               ]),
            ),
         },
      },
   };
}

/** Jev through OpenRouter's Decisions API. */
export class OpenRouterJev implements CommandJudge {
   constructor(
      private readonly apiKey: string,
      private readonly model: string,
      private readonly url = "https://openrouter.ai/api/alpha/decisions",
      private readonly timeoutMs = 10_000,
   ) {}

   async judge(message: string, devices: Device[], commands: Command[]): Promise<JudgeResult> {
      const started = Date.now();
      let response: Response;
      try {
         response = await fetch(this.url, {
            method: "POST",
            headers: {
               Authorization: `Bearer ${this.apiKey}`,
               "Content-Type": "application/json",
            },
            body: JSON.stringify(buildRequest(this.model, message, devices, commands)),
            signal: AbortSignal.timeout(this.timeoutMs),
         });
      } catch (error) {
         throw new JevError(`Jev did not answer: ${(error as Error).message}`);
      }
      if (!response.ok) {
         const detail = (await response.text()).slice(0, 300);
         throw new JevError(`Jev said ${response.status}: ${detail}`);
      }
      const parsed = responseSchema.safeParse(await response.json());
      if (!parsed.success) {
         throw new JevError(`Unexpected answer from Jev: ${parsed.error.message.slice(0, 300)}`);
      }
      const { answers, usage } = parsed.data;
      return {
         judgement: {
            isCommand: answers.is_command.noul,
            isDeferred: answers.is_deferred.noul,
            isNegated: answers.is_negated.noul,
            isMultiple: answers.is_multiple.noul,
            namesDevice: answers.names_device.noul,
            commands: Object.fromEntries(
               commands.map((command, index) => [
                  command.id,
                  answers.command.probabilities[label(index)] ?? 0,
               ]),
            ),
         },
         usage: {
            inputTokens: usage.input_tokens,
            cost: usage.cost,
            latencyMs: Date.now() - started,
         },
      };
   }
}
