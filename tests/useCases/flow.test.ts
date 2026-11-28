import pino from "pino";
import { describe, expect, it } from "vitest";
import { ServiceCall } from "../../src/entities/command";
import { Judgement } from "../../src/entities/command/decide";
import { Device } from "../../src/entities/device";
import { InMemoryChoiceRepository } from "../../src/persistence/inMemory/choice";
import { ChoiceService } from "../../src/services/choice";
import { ChooseOptionUseCase } from "../../src/useCases/chooseOption";
import { ChoiceExpiredError } from "../../src/useCases/chooseOption/errors";
import { HandleMessageUseCase } from "../../src/useCases/handleMessage";
import { ac, light, thresholds } from "../fixtures";

function setup(commands: Record<string, number>, devices: Device[] = [light, ac]) {
   const calls: ServiceCall[] = [];
   let asked = 0;
   let time = 0;
   const homeAssistant = {
      getDevices: async (ids: string[]) => devices.filter((d) => ids.includes(d.entityId)),
      callService: async (call: ServiceCall) => void calls.push(call),
   };
   const judgement: Judgement = {
      isCommand: 0.95,
      isDeferred: 0,
      isNegated: 0,
      isMultiple: 0,
      namesDevice: 1,
      commands,
   };
   const judge = {
      judge: async () => {
         asked++;
         return { judgement, usage: { inputTokens: 1, latencyMs: 1 } };
      },
   };
   const logger = pino({ level: "silent" });
   const choices = new ChoiceService(new InMemoryChoiceRepository(), 1000, () => time);
   const ids = devices.map((d) => d.entityId);
   return {
      calls,
      asked: () => asked,
      pass: (ms: number) => (time += ms),
      handle: new HandleMessageUseCase(homeAssistant, judge, choices, ids, thresholds, 0, logger),
      choose: new ChooseOptionUseCase(homeAssistant, choices, 0, logger),
   };
}

describe("message flow", () => {
   it("runs a clear command", async () => {
      const t = setup({ "light.bed/on": 0.95 });
      expect((await t.handle.execute({ message: "light on" })).kind).toBe("done");
      expect(t.calls).toEqual([
         { domain: "light", service: "turn_on", data: { entity_id: "light.bed" } },
      ]);
   });

   it("runs a picked option once, without asking the model again", async () => {
      const t = setup({ "light.bed/off": 0.5, "climate.ac/off": 0.45 });
      const offer = await t.handle.execute({ message: "off" });
      if (offer.kind !== "choose") throw new Error(offer.kind);
      expect(t.calls).toHaveLength(0);

      await t.choose.execute({ choiceId: offer.choiceId, index: 1 });
      expect(t.calls.map((c) => c.data.entity_id)).toEqual(["climate.ac"]);
      expect(t.asked()).toBe(1);
      await expect(t.choose.execute({ choiceId: offer.choiceId, index: 0 })).rejects.toThrow(
         ChoiceExpiredError,
      );
   });

   it("expires old choices", async () => {
      const t = setup({ "light.bed/off": 0.5, "climate.ac/off": 0.45 });
      const offer = await t.handle.execute({ message: "off" });
      if (offer.kind !== "choose") throw new Error(offer.kind);
      t.pass(1001);
      await expect(t.choose.execute({ choiceId: offer.choiceId, index: 0 })).rejects.toThrow(
         ChoiceExpiredError,
      );
      expect(t.calls).toHaveLength(0);
   });

   it("answers a question without calling a service", async () => {
      const t = setup({ "*/status": 0.95 });
      const outcome = await t.handle.execute({ message: "what is there?" });
      expect(outcome).toMatchObject({ kind: "report" });
      if (outcome.kind === "report") expect(outcome.devices).toHaveLength(2);
      expect(t.calls).toHaveLength(0);
   });

   it("asks for the value after a numeric option is picked", async () => {
      const t = setup({ "climate.ac/temperature": 0.5, "light.bed/brightness": 0.45 });
      const offer = await t.handle.execute({ message: "change it" });
      if (offer.kind !== "choose") throw new Error(offer.kind);
      const values = await t.choose.execute({ choiceId: offer.choiceId, index: 0 });
      if (values.kind !== "choose") throw new Error(values.kind);
      await t.choose.execute({ choiceId: values.choiceId, index: 1 });
      expect(t.calls[0].data).toEqual({ entity_id: "climate.ac", temperature: 24 });
   });

   it("leaves an unavailable device alone", async () => {
      const t = setup({ "light.bed/on": 0.95 }, [{ ...light, state: "unavailable" }]);
      expect((await t.handle.execute({ message: "light on" })).kind).toBe("unavailable");
      expect(t.calls).toHaveLength(0);
   });
});
