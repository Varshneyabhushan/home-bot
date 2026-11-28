import { z } from "zod";

export function parseInput<T>(
   schema: z.ZodType<T>,
   input: unknown,
   error: new (m: string) => Error,
) {
   const result = schema.safeParse(input);
   if (!result.success) throw new error(z.prettifyError(result.error));
   return result.data;
}
