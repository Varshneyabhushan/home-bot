import { z } from "zod";

export const schema = z.object({ message: z.string().trim().min(1).max(500) });
