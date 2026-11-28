import { z } from "zod";

export const schema = z.object({ choiceId: z.uuid(), index: z.number().int().min(0) });
