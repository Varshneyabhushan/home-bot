import { BoundCommand, serviceCallFor } from "../../entities/command";
import { Device, isAvailable } from "../../entities/device";
import { HomeAssistant } from "../../integrations/HomeAssistant";

export type Execution =
   | { kind: "done"; bound: BoundCommand; device: Device }
   | { kind: "report"; devices: Device[] }
   | { kind: "unavailable"; deviceName: string };

export async function execute(
   bound: BoundCommand,
   homeAssistant: HomeAssistant,
   settleMs: number,
): Promise<Execution> {
   const { entityId, deviceName, reads } = bound.command;
   const call = serviceCallFor(bound);
   if (!call) {
      return { kind: "report", devices: await homeAssistant.getDevices(reads ?? [entityId]) };
   }

   const read = async () => (await homeAssistant.getDevices([entityId]))[0];
   const before = await read();
   if (!before || !isAvailable(before)) return { kind: "unavailable", deviceName };

   await homeAssistant.callService(call);
   // Cloud devices report their new state a moment after accepting the command.
   await new Promise((resolve) => setTimeout(resolve, settleMs));
   return { kind: "done", bound, device: (await read()) ?? before };
}
