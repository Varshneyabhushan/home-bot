export class JevError extends Error {
   constructor(message: string) {
      super(message);
      this.name = "JevError";
   }
}
