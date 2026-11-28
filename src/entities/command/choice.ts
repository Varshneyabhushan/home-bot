import { BoundCommand } from "./index";

/** Options waiting for the user to pick one. */
export interface Choice {
   id: string;
   options: BoundCommand[];
   expiresAt: number;
}
