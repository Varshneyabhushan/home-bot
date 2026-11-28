import { Thresholds } from "../src/entities/command/decide";
import { Device } from "../src/entities/device";

export const thresholds: Thresholds = {
   ignoreBelow: 0.3,
   commandAtLeast: 0.7,
   runAtLeast: 0.7,
   runMargin: 0.25,
   flagAtLeast: 0.5,
   suggestAtLeast: 0.05,
   maxSuggestions: 4,
};

const device = (entityId: string, name: string, extra: Partial<Device> = {}): Device => ({
   entityId,
   domain: entityId.split(".")[0],
   name,
   aliases: [],
   state: "off",
   attributes: {},
   ...extra,
});

export const light = device("light.bed", "Bedroom light", {
   attributes: { supported_color_modes: ["color_temp", "rgbw"], effect_list: ["Cozy"] },
});

export const ac = device("climate.ac", "AC", {
   state: "cool",
   attributes: {
      supported_features: 409,
      hvac_modes: ["off", "cool", "fan_only"],
      fan_modes: ["low", "high"],
      preset_modes: ["none", "sleep"],
      min_temp: 16,
      max_temp: 30,
      temperature: 24,
   },
});

export const tv = device("media_player.tv", "TV", {
   state: "idle",
   attributes: { supported_features: 137093 },
});
