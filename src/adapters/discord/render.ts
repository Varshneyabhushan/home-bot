import { describeCommand } from "../../entities/command";
import { Device } from "../../entities/device";
import { Outcome } from "../../useCases/shared/outcome";

export interface Button {
   id: string;
   label: string;
   style: "option" | "confirm" | "cancel";
}

export interface Reply {
   text: string;
   buttons: Button[];
}

export function describeState({ domain, state, attributes }: Device): string {
   const parts = [state.replace("_", " ")];
   const number = (key: string) =>
      typeof attributes[key] === "number" ? (attributes[key] as number) : undefined;

   if (domain === "climate") {
      const target = number("temperature");
      const room = number("current_temperature");
      if (target !== undefined) parts.push(`set to ${target}°C`);
      if (room !== undefined) parts.push(`room ${room}°C`);
      if (attributes.fan_mode) parts.push(`fan ${attributes.fan_mode}`);
      if (attributes.preset_mode && attributes.preset_mode !== "none") {
         parts.push(`preset ${attributes.preset_mode}`);
      }
   }
   if (domain === "light" && state === "on") {
      const brightness = number("brightness");
      if (brightness !== undefined) parts.push(`${Math.round((brightness / 255) * 100)}%`);
      if (attributes.effect) parts.push(`effect ${attributes.effect}`);
   }
   if (domain === "media_player") {
      const volume = number("volume_level");
      if (volume !== undefined) parts.push(`volume ${Math.round(volume * 100)}%`);
      if (attributes.is_volume_muted) parts.push("muted");
      if (attributes.media_title) parts.push(`"${attributes.media_title}"`);
   }
   return parts.join(", ");
}

const withRoom = ({ name, room }: Device) => (room ? `${name} (${room})` : name);

/** One line for one device; several are grouped under their rooms. */
function report(devices: Device[]): string {
   if (devices.length === 1) return `${withRoom(devices[0])}: ${describeState(devices[0])}`;
   const rooms = new Map<string, Device[]>();
   for (const device of devices) {
      const room = device.room ?? "No room";
      rooms.set(room, [...(rooms.get(room) ?? []), device]);
   }
   return [...rooms]
      .map(([room, inRoom]) =>
         [
            `**${room}**`,
            ...inRoom.map((device) => `• ${device.name}: ${describeState(device)}`),
         ].join("\n"),
      )
      .join("\n");
}

const IGNORED = {
   "not-a-command": "That doesn't look like a device command.",
   deferred: "I can only act right away, with no timers or conditions. Nothing changed.",
   negated: "Okay, I changed nothing.",
};

export function render(outcome: Outcome): Reply {
   const plain = (text: string): Reply => ({ text, buttons: [] });
   switch (outcome.kind) {
      case "done":
         return plain(
            `✅ ${describeCommand(outcome.bound)}\nNow: ${describeState(outcome.device)}`,
         );
      case "report":
         return plain(report(outcome.devices));
      case "unavailable":
         return plain(`${outcome.deviceName} is unavailable. Nothing changed.`);
      case "ignore":
         return plain(IGNORED[outcome.reason]);
      case "choose": {
         const cancel: Button = {
            id: `cancel:${outcome.choiceId}`,
            label: "Cancel",
            style: "cancel",
         };
         const [only] = outcome.options;
         // One complete command left is a yes or no question.
         if (outcome.options.length === 1 && !(only.command.number && only.value === undefined)) {
            return {
               text: `Did you mean **${describeCommand(only)}**?`,
               buttons: [
                  { id: `pick:${outcome.choiceId}:0`, label: "Confirm", style: "confirm" },
                  cancel,
               ],
            };
         }
         return {
            text: outcome.note,
            buttons: [
               ...outcome.options.map((option, index): Button => ({
                  id: `pick:${outcome.choiceId}:${index}`,
                  // Discord rejects labels over 80 characters.
                  label: describeCommand(option).slice(0, 80),
                  style: "option",
               })),
               cancel,
            ],
         };
      }
   }
}
