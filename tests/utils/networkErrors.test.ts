import { describe, expect, it } from "vitest";
import { isNetworkError } from "../../src/utils/networkErrors";

function withCode(message: string, code: string): Error {
   return Object.assign(new Error(message), { code });
}

describe("isNetworkError", () => {
   it("takes a dropped gateway connection for a network error", () => {
      expect(isNetworkError(withCode("socket hang up", "ECONNRESET"))).toBe(true);
      expect(isNetworkError(withCode("getaddrinfo EAI_AGAIN discord.com", "EAI_AGAIN"))).toBe(true);
   });

   it("leaves bugs alone", () => {
      expect(isNetworkError(new TypeError("cannot read properties of undefined"))).toBe(false);
      expect(isNetworkError(withCode("no such file", "ENOENT"))).toBe(false);
      expect(isNetworkError(withCode("odd", 42 as unknown as string))).toBe(false);
   });

   it("copes with things thrown that are not errors", () => {
      expect(isNetworkError(undefined)).toBe(false);
      expect(isNetworkError(null)).toBe(false);
      expect(isNetworkError("ECONNRESET")).toBe(false);
   });
});
