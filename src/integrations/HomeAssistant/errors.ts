export class HomeAssistantError extends Error {
   constructor(message: string) {
      super(message);
      this.name = "HomeAssistantError";
   }
}
