import { Device } from "../device";
import { Command, NumberParameter, ServiceCall } from "./index";

/** Home Assistant's supported_features bits. */
const MEDIA = {
   pause: 1,
   volumeSet: 4,
   mute: 8,
   previous: 16,
   next: 32,
   turnOn: 128,
   turnOff: 256,
   volumeStep: 1024,
   stop: 4096,
   play: 16384,
};
const CLIMATE = { temperature: 1, fanMode: 8, presetMode: 16, turnOff: 128, turnOn: 256 };

const COLOURS = ["red", "orange", "yellow", "green", "cyan", "blue", "purple", "pink"];
const WHITES = [
   { name: "warm white", kelvin: 2700 },
   { name: "neutral white", kelvin: 4000 },
   { name: "cool white (daylight)", kelvin: 6500 },
];

type Extra = { data?: Record<string, unknown>; number?: NumberParameter };

/** The entity id of the one command that isn't about a single device. */
export const EVERY_DEVICE = "*";

export function overviewCommand(devices: Device[]): Command {
   return {
      id: `${EVERY_DEVICE}/status`,
      entityId: EVERY_DEVICE,
      deviceName: "All devices",
      deviceNaming: { name: "All devices", aliases: [] },
      label: "list every device in the home, with its room and state",
      reads: devices.map((device) => device.entityId),
   };
}

/** Everything that can be asked right now. */
export function catalogFor(devices: Device[]): Command[] {
   return [...devices.flatMap(commandsFor), overviewCommand(devices)];
}

/** Every command a device supports right now, as Home Assistant reports it. */
export function commandsFor(device: Device): Command[] {
   const deviceNaming = { name: device.name, aliases: device.aliases, room: device.room };
   const commands: Command[] = [
      {
         id: `${device.entityId}/status`,
         entityId: device.entityId,
         deviceName: device.name,
         deviceNaming,
         label: "say its current state, or where it is",
         reads: [device.entityId],
      },
   ];

   const add = (key: string, label: string, service: string, extra: Extra = {}) => {
      const [domain, name] = service.split(".");
      const call: ServiceCall = {
         domain,
         service: name,
         data: { entity_id: device.entityId, ...extra.data },
      };
      commands.push({
         id: `${device.entityId}/${key}`,
         entityId: device.entityId,
         deviceName: device.name,
         deviceNaming,
         label,
         service: call,
         ...(extra.number && { number: extra.number }),
      });
   };

   const attributes = device.attributes;
   const features = Number(attributes.supported_features ?? 0);
   const has = (bit: number) => (features & bit) !== 0;
   const list = (key: string): string[] => (attributes[key] as string[] | undefined) ?? [];

   switch (device.domain) {
      case "switch":
         add("on", "turn on", "switch.turn_on");
         add("off", "turn off", "switch.turn_off");
         break;

      case "light": {
         add("on", "turn on", "light.turn_on");
         add("off", "turn off", "light.turn_off");
         const modes = list("supported_color_modes");
         if (modes.some((mode) => mode !== "onoff")) {
            add("brightness", "set brightness", "light.turn_on", {
               number: {
                  field: "brightness_pct",
                  min: 1,
                  max: 100,
                  unit: "%",
                  suggestions: [10, 40, 70, 100],
                  scale: 1,
               },
            });
            add("brighter", "make brighter", "light.turn_on", {
               data: { brightness_step_pct: 20 },
            });
            add("dimmer", "make dimmer", "light.turn_on", { data: { brightness_step_pct: -20 } });
         }
         if (modes.includes("color_temp")) {
            for (const white of WHITES) {
               add(`white:${white.kelvin}`, `set to ${white.name}`, "light.turn_on", {
                  data: { color_temp_kelvin: white.kelvin },
               });
            }
         }
         if (modes.some((mode) => ["hs", "rgb", "rgbw", "rgbww", "xy"].includes(mode))) {
            for (const colour of COLOURS) {
               add(`colour:${colour}`, `set colour to ${colour}`, "light.turn_on", {
                  data: { color_name: colour },
               });
            }
         }
         for (const effect of list("effect_list")) {
            add(`effect:${effect}`, `start the "${effect}" light effect`, "light.turn_on", {
               data: { effect },
            });
         }
         break;
      }

      case "climate": {
         if (has(CLIMATE.turnOn)) add("on", "turn on", "climate.turn_on");
         if (has(CLIMATE.turnOff)) add("off", "turn off", "climate.turn_off");
         if (has(CLIMATE.temperature)) {
            const min = Number(attributes.min_temp ?? 16);
            const max = Number(attributes.max_temp ?? 30);
            add("temperature", "set temperature", "climate.set_temperature", {
               number: {
                  field: "temperature",
                  min,
                  max,
                  unit: "°C",
                  suggestions: [22, 24, 26].filter((value) => value >= min && value <= max),
                  scale: 1,
               },
            });
            const target = attributes.temperature;
            const step = Number(attributes.target_temp_step ?? 1);
            if (typeof target === "number") {
               if (target - step >= min) {
                  add("cooler", "lower the temperature a step", "climate.set_temperature", {
                     data: { temperature: target - step },
                  });
               }
               if (target + step <= max) {
                  add("warmer", "raise the temperature a step", "climate.set_temperature", {
                     data: { temperature: target + step },
                  });
               }
            }
         }
         for (const mode of list("hvac_modes").filter((mode) => mode !== "off")) {
            add(`mode:${mode}`, `set mode to ${mode.replace("_", " ")}`, "climate.set_hvac_mode", {
               data: { hvac_mode: mode },
            });
         }
         if (has(CLIMATE.fanMode)) {
            for (const mode of list("fan_modes")) {
               add(`fan:${mode}`, `set fan speed to ${mode}`, "climate.set_fan_mode", {
                  data: { fan_mode: mode },
               });
            }
         }
         if (has(CLIMATE.presetMode)) {
            for (const preset of list("preset_modes")) {
               const label = preset === "none" ? "clear the preset" : `set preset to ${preset}`;
               add(`preset:${preset}`, label, "climate.set_preset_mode", {
                  data: { preset_mode: preset },
               });
            }
         }
         break;
      }

      case "media_player": {
         if (has(MEDIA.turnOn)) add("on", "turn on", "media_player.turn_on");
         if (has(MEDIA.turnOff)) add("off", "turn off", "media_player.turn_off");
         if (has(MEDIA.play)) add("play", "play / resume", "media_player.media_play");
         if (has(MEDIA.pause)) add("pause", "pause", "media_player.media_pause");
         if (has(MEDIA.stop)) add("stop", "stop playback", "media_player.media_stop");
         if (has(MEDIA.next)) add("next", "next track", "media_player.media_next_track");
         if (has(MEDIA.previous)) {
            add("previous", "previous track", "media_player.media_previous_track");
         }
         if (has(MEDIA.volumeSet)) {
            add("volume", "set volume", "media_player.volume_set", {
               number: {
                  field: "volume_level",
                  min: 0,
                  max: 100,
                  unit: "%",
                  suggestions: [10, 30, 50, 70],
                  scale: 0.01,
               },
            });
         }
         if (has(MEDIA.volumeSet) || has(MEDIA.volumeStep)) {
            add("louder", "volume up", "media_player.volume_up");
            add("quieter", "volume down", "media_player.volume_down");
         }
         if (has(MEDIA.mute)) {
            add("mute", "mute", "media_player.volume_mute", { data: { is_volume_muted: true } });
            add("unmute", "unmute", "media_player.volume_mute", {
               data: { is_volume_muted: false },
            });
         }
         break;
      }
   }

   return commands;
}
