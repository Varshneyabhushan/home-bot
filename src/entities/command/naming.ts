import { DeviceNaming } from "./index";

/** Lower case, punctuation gone, plurals folded ("speakers" is "speaker"), padded for matching. */
function normalise(text: string): string {
   const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
   const singular = words.map((word) => (word.length > 3 ? word.replace(/s$/, "") : word));
   return ` ${singular.join(" ")} `;
}

const phrases = ({ name, aliases, room }: DeviceNaming) =>
   [name, ...aliases, ...(room ? [room] : [])].map(normalise);

/**
 * Whether the message picks this device out from the others: it uses the device's name, an
 * alias, its room or a word of its name that none of the others could also be called by.
 */
export function singlesOut(message: string, device: DeviceNaming, others: DeviceNaming[]) {
   const said = normalise(message);
   const taken = others.flatMap(phrases);
   const words = normalise(device.name)
      .trim()
      .split(" ")
      .map((word) => ` ${word} `);
   return [...phrases(device), ...words].some(
      (term) => said.includes(term) && !taken.some((phrase) => phrase.includes(term)),
   );
}

/** Whether the message mentions what this device is (the last word of its name) or its room. */
export function mentions(message: string, { name, room }: DeviceNaming) {
   const said = normalise(message);
   const kind = normalise(name).trim().split(" ").at(-1)!;
   return said.includes(` ${kind} `) || (!!room && said.includes(normalise(room)));
}
