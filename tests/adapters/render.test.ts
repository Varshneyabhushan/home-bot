import { describe, expect, it } from "vitest";
import { render } from "../../src/adapters/discord/render";
import { commandsFor } from "../../src/entities/command/catalog";
import { ac, light, tv } from "../fixtures";

const commands = commandsFor(ac);
const find = (key: string) => commands.find((c) => c.id === `climate.ac/${key}`)!;
const choose = (keys: string[]) =>
   render({
      kind: "choose",
      choiceId: "x",
      note: "Which did you mean?",
      options: keys.map((key) => ({ command: find(key) })),
   });

describe("render", () => {
   it("turns a single command into confirm or cancel", () => {
      const reply = choose(["fan:low"]);
      expect(reply.text).toBe("Did you mean **AC: set fan speed to low**?");
      expect(reply.buttons.map((b) => [b.id, b.label])).toEqual([
         ["pick:x:0", "Confirm"],
         ["cancel:x", "Cancel"],
      ]);
   });

   it("lists several commands with cancel", () => {
      expect(choose(["on", "off"]).buttons.map((b) => b.label)).toEqual([
         "AC: turn on",
         "AC: turn off",
         "Cancel",
      ]);
   });

   it("groups a report by room", () => {
      const devices = [{ ...light, room: "Bedroom" }, tv, { ...ac, room: "Bedroom" }];
      expect(render({ kind: "report", devices }).text).toBe(
         "**Bedroom**\n• Bedroom light: off\n• AC: cool, set to 24°C\n**No room**\n• TV: idle",
      );
   });

   it("names the room of a single device", () => {
      const reply = render({ kind: "report", devices: [{ ...light, room: "Bedroom" }] });
      expect(reply.text).toBe("Bedroom light (Bedroom): off");
   });
});
