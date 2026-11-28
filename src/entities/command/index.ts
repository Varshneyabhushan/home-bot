export interface ServiceCall {
   domain: string;
   service: string;
   data: Record<string, unknown>;
}

export interface NumberParameter {
   field: string;
   min: number;
   max: number;
   unit: string;
   /** Values offered as buttons when the message has none. */
   suggestions: number[];
   /** What the number the user types is multiplied by before it is sent. */
   scale: number;
}

export interface DeviceNaming {
   name: string;
   aliases: string[];
   room?: string;
}

/** One thing that can be asked of one device. */
export interface Command {
   id: string;
   entityId: string;
   deviceName: string;
   /** What a message can call the device: its name, aliases and room. */
   deviceNaming: DeviceNaming;
   /** Reads after the device name: "AC: set temperature". */
   label: string;
   /** Absent for a question, which changes nothing. */
   service?: ServiceCall;
   /** For a question: the entities its answer reports on. */
   reads?: string[];
   number?: NumberParameter;
}

/** A command with its number filled in, if it needs one. */
export interface BoundCommand {
   command: Command;
   value?: number;
}

export function describeCommand({ command, value }: BoundCommand): string {
   const suffix = value === undefined ? "" : ` ${value}${command.number?.unit ?? ""}`;
   return `${command.deviceName}: ${command.label}${suffix}`;
}

export function serviceCallFor({ command, value }: BoundCommand): ServiceCall | undefined {
   const { service, number } = command;
   if (!service || !number) return service;
   if (value === undefined) throw new Error(`${command.id} needs a value`);
   // toFixed trims float noise such as 0.29999999999999999 for a 30% volume.
   const scaled = Number((value * number.scale).toFixed(4));
   return { ...service, data: { ...service.data, [number.field]: scaled } };
}
