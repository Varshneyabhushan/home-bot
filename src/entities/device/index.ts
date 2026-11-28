export interface Device {
   entityId: string;
   domain: string;
   name: string;
   aliases: string[];
   room?: string;
   state: string;
   attributes: Record<string, unknown>;
}

export function isAvailable(device: Device): boolean {
   return device.state !== "unavailable";
}
