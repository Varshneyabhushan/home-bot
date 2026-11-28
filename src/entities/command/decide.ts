import { extractNumbers } from "../../utils/numbers";
import { BoundCommand, Command } from "./index";
import { EVERY_DEVICE } from "./catalog";
import { mentions, singlesOut } from "./naming";

/** What the decision model says about a message. All values are probabilities. */
export interface Judgement {
   isCommand: number;
   /** Asks for something later, on a schedule, or under a condition. */
   isDeferred: number;
   /** Asks for something not to be done. */
   isNegated: number;
   /** Asks for more than one separate action. */
   isMultiple: number;
   /** Says which device, or which kind of device, it is about. */
   namesDevice: number;
   /** Probability per command id. */
   commands: Record<string, number>;
}

export interface Thresholds {
   /** Below this, the message is not about the devices: do nothing. */
   ignoreBelow: number;
   /** A command runs by itself only at or above this on "is a command" ... */
   commandAtLeast: number;
   /** ... with the top command at least this likely ... */
   runAtLeast: number;
   /** ... and this far ahead of the second. */
   runMargin: number;
   /** At or above this, a message counts as deferred, negated or multiple. */
   flagAtLeast: number;
   /** Commands less likely than this aren't worth a button (the top ones are shown anyway). */
   suggestAtLeast: number;
   maxSuggestions: number;
}

export type Decision =
   | { kind: "ignore"; reason: "not-a-command" | "deferred" | "negated" }
   | { kind: "run"; bound: BoundCommand }
   | { kind: "choose"; note: string; options: BoundCommand[] };

/** "off" in "light.bed/off": the same action on another device has the same one. */
const actionOf = ({ id }: Command) => id.slice(id.indexOf("/") + 1);

const kindOf = ({ entityId }: Command) => entityId.split(".")[0];

const fits = (command: Command, value: number) =>
   command.number !== undefined && value >= command.number.min && value <= command.number.max;

/**
 * "Where are the lights?" is about every light: a question about one device is answered for all
 * of its kind unless the message singles that device out.
 */
function widen(message: string, command: Command, catalog: Command[]): Command {
   if (command.entityId === EVERY_DEVICE) {
      // "Which speakers are there?" is a list too, of the speakers.
      const named = catalog.filter(
         (other) =>
            !other.service &&
            other.entityId !== EVERY_DEVICE &&
            mentions(message, other.deviceNaming),
      );
      return named.length ? { ...command, reads: named.map((other) => other.entityId) } : command;
   }
   const others = catalog.filter(
      (other) =>
         !other.service && other.entityId !== command.entityId && kindOf(other) === kindOf(command),
   );
   const named = others.map((other) => other.deviceNaming);
   if (others.length === 0 || singlesOut(message, command.deviceNaming, named)) return command;
   const kind = catalog.filter((other) => !other.service && kindOf(other) === kindOf(command));
   return { ...command, reads: kind.map((other) => other.entityId) };
}

/** Fills a command's number from the message when exactly one number in it fits. */
function bind(command: Command, numbers: number[]): BoundCommand {
   if (numbers.length === 1 && fits(command, numbers[0])) return { command, value: numbers[0] };
   return { command };
}

export function decide(
   message: string,
   judgement: Judgement,
   catalog: Command[],
   thresholds: Thresholds,
): Decision {
   if (judgement.isCommand < thresholds.ignoreBelow) {
      return { kind: "ignore", reason: "not-a-command" };
   }
   // These two never become buttons: running anything now would be the opposite of what was asked.
   if (judgement.isNegated >= thresholds.flagAtLeast) return { kind: "ignore", reason: "negated" };
   if (judgement.isDeferred >= thresholds.flagAtLeast) {
      return { kind: "ignore", reason: "deferred" };
   }

   const ranked = catalog
      .map((command) => ({ command, probability: judgement.commands[command.id] ?? 0 }))
      .sort((a, b) => b.probability - a.probability);
   if (ranked.length === 0) return { kind: "ignore", reason: "not-a-command" };

   const [top, second] = ranked;
   // A question changes nothing, so it needs no margin over other questions.
   const asking = ranked
      .filter((entry) => !entry.command.service)
      .reduce((sum, entry) => sum + entry.probability, 0);
   if (
      !top.command.service &&
      asking >= thresholds.runAtLeast &&
      judgement.isMultiple < thresholds.flagAtLeast
   ) {
      return { kind: "run", bound: { command: widen(message, top.command, catalog) } };
   }

   const numbers = extractNumbers(message);
   const likely = ranked.filter((entry) => entry.probability >= thresholds.suggestAtLeast);
   const options = (likely.length > 0 ? likely : ranked.slice(0, 3))
      .slice(0, thresholds.maxSuggestions)
      .map((entry) => bind(entry.command, numbers));
   const choose = (note: string): Decision => ({ kind: "choose", note, options });

   if (judgement.isMultiple >= thresholds.flagAtLeast) {
      return choose("I do one thing at a time. Which first?");
   }
   const clear =
      judgement.isCommand >= thresholds.commandAtLeast &&
      top.probability >= thresholds.runAtLeast &&
      top.probability - (second?.probability ?? 0) >= thresholds.runMargin;
   if (!clear) return choose("Which did you mean?");

   const { command } = top;
   // The model leans to one device even when none is named, so that ambiguity is checked here.
   const sameAction = ranked.filter(
      (entry) => entry.command.service && actionOf(entry.command) === actionOf(command),
   );
   const chooseDevice = (entries: typeof ranked): Decision => ({
      kind: "choose",
      note: "Which device?",
      options: entries
         .slice(0, thresholds.maxSuggestions)
         .map((entry) => bind(entry.command, numbers)),
   });
   if (judgement.namesDevice < thresholds.flagAtLeast && sameAction.length > 1) {
      return chooseDevice(sameAction);
   }
   // "The light" names a kind of device, not which one. With several of a kind, the words decide.
   const sameKind = sameAction.filter((entry) => kindOf(entry.command) === kindOf(command));
   const others = sameKind.filter((entry) => entry.command.entityId !== command.entityId);
   const named = others.map((entry) => entry.command.deviceNaming);
   if (command.service && others.length > 0 && !singlesOut(message, command.deviceNaming, named)) {
      return chooseDevice(sameKind);
   }
   if (!command.number) {
      // A number the command can't use means part of the message would be dropped.
      return numbers.length === 0
         ? { kind: "run", bound: { command } }
         : choose("I can't use the number in that. Did you mean one of these?");
   }
   const bound = bind(command, numbers);
   if (bound.value !== undefined) return { kind: "run", bound };

   const { min, max, unit } = command.number;
   const note =
      numbers.length === 0
         ? `${command.deviceName}: ${command.label} to what?`
         : `I need one value between ${min}${unit} and ${max}${unit}.`;
   return { kind: "choose", note, options: valueOptions(command) };
}

/** The buttons for a command that still needs its number. */
export function valueOptions(command: Command): BoundCommand[] {
   return (command.number?.suggestions ?? []).map((value) => ({ command, value }));
}
