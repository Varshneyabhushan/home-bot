/**
 * Numbers written as digits. Jev can't extract text, so this is where "24" or "30%" comes from.
 * The minus sign is ignored: no device here takes a negative value.
 */
export function extractNumbers(text: string): number[] {
   // Discord mentions and emoji carry long numeric ids that are not values.
   const plain = text.replace(/<[^>]*>/g, " ");
   return (plain.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}
