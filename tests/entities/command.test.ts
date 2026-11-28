import { describe, expect, it } from "vitest";
import { serviceCallFor } from "../../src/entities/command";
import { catalogFor, commandsFor } from "../../src/entities/command/catalog";
import { decide, Judgement } from "../../src/entities/command/decide";
import { extractNumbers } from "../../src/utils/numbers";
import { ac, light, thresholds, tv } from "../fixtures";

const catalog = [light, ac, tv].flatMap(commandsFor);
const find = (id: string) => catalog.find((command) => command.id === id)!;
const keys = (id: string) =>
   catalog.filter((c) => c.entityId === id).map((c) => c.id.split("/")[1]);

const judged = (commands: Record<string, number>, extra: Partial<Judgement> = {}): Judgement => ({
   isCommand: 0.95,
   isDeferred: 0.02,
   isNegated: 0.02,
   isMultiple: 0.02,
   namesDevice: 1,
   commands,
   ...extra,
});
const run = (message: string, judgement: Judgement) =>
   decide(message, judgement, catalog, thresholds);

describe("catalog", () => {
   it("offers only what the device supports", () => {
      expect(keys("media_player.tv")).toEqual([
         "status",
         "on",
         "off",
         "pause",
         "stop",
         "volume",
         "louder",
         "quieter",
      ]);
   });

   it("steps the AC temperature from its current target", () => {
      expect(serviceCallFor({ command: find("climate.ac/cooler") })?.data.temperature).toBe(23);
   });

   it("scales a volume percentage to Home Assistant's 0-1", () => {
      const call = serviceCallFor({ command: find("media_player.tv/volume"), value: 30 });
      expect(call?.data).toEqual({ entity_id: "media_player.tv", volume_level: 0.3 });
   });

   it("has unique ids that fit Jev's limit", () => {
      expect(new Set(catalog.map((c) => c.id)).size).toBe(catalog.length);
      expect(catalog.length).toBeLessThanOrEqual(255);
   });
});

describe("numbers", () => {
   it("reads digits and skips Discord ids", () => {
      expect(extractNumbers("set <@12345> ac to 24.5 and 30%")).toEqual([24.5, 30]);
   });
});

describe("decide", () => {
   it("runs a clear command", () => {
      const decision = run("light off", judged({ "light.bed/off": 0.92, "climate.ac/off": 0.03 }));
      expect(decision).toMatchObject({ kind: "run", bound: { command: { id: "light.bed/off" } } });
   });

   it("offers the likely commands when two are close", () => {
      const decision = run(
         "turn it off",
         judged({ "light.bed/off": 0.45, "climate.ac/off": 0.4, "media_player.tv/off": 0.1 }),
      );
      expect(decision.kind).toBe("choose");
      if (decision.kind === "choose") {
         expect(decision.options.map((o) => o.command.entityId)).toEqual([
            "light.bed",
            "climate.ac",
            "media_player.tv",
         ]);
      }
   });

   it("does not run a top command that leads by too little", () => {
      const decision = run("off", judged({ "light.bed/off": 0.72, "climate.ac/off": 0.5 }));
      expect(decision.kind).toBe("choose");
   });

   it("asks which device when none is named and several could do it", () => {
      const decision = run("off", judged({ "light.bed/off": 0.95 }, { namesDevice: 0.1 }));
      expect(decision).toMatchObject({ kind: "choose", note: "Which device?" });
      if (decision.kind === "choose") expect(decision.options.length).toBeGreaterThan(1);
   });

   it("runs without a device name when only one could do it", () => {
      const judgement = judged({ "climate.ac/temperature": 0.95 }, { namesDevice: 0.1 });
      expect(run("22", judgement).kind).toBe("run");
   });

   describe("two of a kind", () => {
      const bedroom = { ...light, aliases: ["light", "lamp"], room: "Bedroom" };
      const kitchen = { ...light, entityId: "light.kit", name: "Kitchen light", room: "Kitchen" };
      const two = [bedroom, kitchen].flatMap(commandsFor);
      const off = (message: string, id = "light.bed/off") =>
         decide(message, judged({ [id]: 0.97 }), two, thresholds);

      it.each(["turn off the light", "lights off", "turn it off"])("asks: %s", (message) => {
         const decision = off(message);
         expect(decision).toMatchObject({ kind: "choose", note: "Which device?" });
         if (decision.kind === "choose") expect(decision.options).toHaveLength(2);
      });

      it.each([
         ["bedroom light off", "light.bed/off"],
         ["lamp off", "light.bed/off"],
         ["kitchen lights off", "light.kit/off"],
         ["off in the kitchen", "light.kit/off"],
      ])("runs: %s", (message, id) => {
         expect(off(message, id)).toMatchObject({ kind: "run", bound: { command: { id } } });
      });

      it("asks when the model's pick is not the device named", () => {
         expect(off("kitchen light off", "light.bed/off").kind).toBe("choose");
      });
   });

   describe("questions", () => {
      const bedroom = { ...light, aliases: ["light"], room: "Bedroom" };
      const kitchen = { ...light, entityId: "light.kit", name: "Kitchen light", room: "Kitchen" };
      const home = catalogFor([bedroom, kitchen, ac]);
      const ask = (message: string, commands: Record<string, number>) =>
         decide(message, judged(commands), home, thresholds);
      const reads = (...ids: string[]) => ({
         kind: "run",
         bound: { command: { reads: ids } },
      });

      it("reports every device of a kind unless one is singled out", () => {
         const split = { "light.bed/status": 0.55, "light.kit/status": 0.4 };
         expect(ask("where are the lights?", split)).toMatchObject(reads("light.bed", "light.kit"));
         expect(ask("is the kitchen light on?", { "light.kit/status": 0.9 })).toMatchObject(
            reads("light.kit"),
         );
      });

      it("lists everything", () => {
         expect(ask("what devices are there?", { "*/status": 0.9 })).toMatchObject(
            reads("light.bed", "light.kit", "climate.ac"),
         );
      });

      it.each([
         ["which lights are there?", ["light.bed", "light.kit"]],
         ["what is in the kitchen?", ["light.kit"]],
         ["list all devices", ["light.bed", "light.kit", "climate.ac"]],
      ])("narrows a list to what is mentioned: %s", (message, ids) => {
         expect(ask(message, { "*/status": 0.9 })).toMatchObject(reads(...ids));
      });

      it("still asks when it may be a change instead", () => {
         const unsure = { "climate.ac/status": 0.6, "climate.ac/temperature": 0.35 };
         expect(ask("ac temperature", unsure).kind).toBe("choose");
      });
   });

   it("takes the number from the message", () => {
      const decision = run("ac 22", judged({ "climate.ac/temperature": 0.9 }));
      expect(decision).toMatchObject({ kind: "run", bound: { value: 22 } });
   });

   it.each(["set ac temperature", "set ac to 45", "ac between 20 and 24"])(
      "asks for a value: %s",
      (message) => {
         const decision = run(message, judged({ "climate.ac/temperature": 0.9 }));
         expect(decision).toMatchObject({ kind: "choose" });
         if (decision.kind === "choose") {
            expect(decision.options.map((option) => option.value)).toEqual([22, 24, 26]);
         }
      },
   );

   it("never drops a number the command can't use", () => {
      expect(run("light off 5", judged({ "light.bed/off": 0.95 })).kind).toBe("choose");
   });

   it("ignores chat", () => {
      const decision = run("hello", judged({ "light.bed/off": 0.9 }, { isCommand: 0.1 }));
      expect(decision).toEqual({ kind: "ignore", reason: "not-a-command" });
   });

   it("only suggests when it is unsure the message is a command", () => {
      const decision = run("dark", judged({ "light.bed/off": 0.9 }, { isCommand: 0.5 }));
      expect(decision.kind).toBe("choose");
   });

   it.each([
      [{ isNegated: 0.8 }, "negated"],
      [{ isDeferred: 0.8 }, "deferred"],
   ])("does nothing for %o", (flags, reason) => {
      const decision = run("x", judged({ "light.bed/off": 0.99 }, flags));
      expect(decision).toEqual({ kind: "ignore", reason });
   });

   it("asks which first for two actions", () => {
      const decision = run("both", judged({ "light.bed/off": 0.9 }, { isMultiple: 0.9 }));
      expect(decision.kind).toBe("choose");
   });
});
