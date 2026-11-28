import { afterEach, describe, expect, it, vi } from "vitest";
import { commandsFor } from "../../src/entities/command/catalog";
import { OpenRouterJev } from "../../src/integrations/Jev";
import { light } from "../fixtures";

describe("OpenRouterJev", () => {
   afterEach(() => vi.unstubAllGlobals());

   it("sends no entity ids, and maps the labels back to commands", async () => {
      const yes = { type: "noul", noul: 0.9 };
      const fetch = vi.fn(async (_url: string, _init: { body: string }) =>
         Response.json({
            answers: {
               is_command: yes,
               is_deferred: yes,
               is_negated: yes,
               is_multiple: yes,
               names_device: yes,
               command: { type: "choice", probabilities: { c2: 0.8 } },
            },
            usage: { input_tokens: 1 },
         }),
      );
      vi.stubGlobal("fetch", fetch);
      const commands = commandsFor(light);
      const { judgement } = await new OpenRouterJev("key", "model").judge("on", [light], commands);

      expect(fetch.mock.calls[0][1].body).not.toContain(light.entityId);
      expect(judgement.commands[commands[1].id]).toBe(0.8);
      expect(judgement.commands[commands[0].id]).toBe(0);
   });
});
