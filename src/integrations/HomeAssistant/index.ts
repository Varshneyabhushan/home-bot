import { z } from "zod";
import { ServiceCall } from "../../entities/command";
import { Device } from "../../entities/device";
import { HomeAssistantError } from "./errors";

export interface HomeAssistant {
   getDevices(entityIds: string[]): Promise<Device[]>;
   callService(call: ServiceCall): Promise<void>;
}

const stateSchema = z.object({
   entity_id: z.string(),
   state: z.string(),
   attributes: z.record(z.string(), z.unknown()),
});

interface RegistryEntry {
   aliases?: (string | null)[];
   area_id?: string | null;
   device_id?: string | null;
}

export class HomeAssistantClient implements HomeAssistant {
   constructor(
      private readonly baseUrl: string,
      private readonly token: string,
      private readonly timeoutMs = 10_000,
   ) {}

   /** Listed entities that exist, in the order asked for. */
   async getDevices(entityIds: string[]): Promise<Device[]> {
      const [states, registry] = await Promise.all([
         this.request("GET", "/api/states").then((body) => z.array(stateSchema).parse(body)),
         this.readRegistry(entityIds),
      ]);
      const byId = new Map(states.map((state) => [state.entity_id, state]));

      return entityIds.flatMap((entityId) => {
         const state = byId.get(entityId);
         if (!state) return [];
         const entry = registry.entries[entityId];
         const deviceArea = entry?.device_id ? registry.deviceAreas[entry.device_id] : undefined;
         const areaId = entry?.area_id ?? deviceArea;
         return [
            {
               entityId,
               domain: entityId.split(".")[0],
               name: String(state.attributes.friendly_name ?? entityId),
               aliases: (entry?.aliases ?? []).filter((alias): alias is string => !!alias),
               room: areaId ? registry.areaNames[areaId] : undefined,
               state: state.state,
               attributes: state.attributes,
            },
         ];
      });
   }

   async callService({ domain, service, data }: ServiceCall): Promise<void> {
      await this.request("POST", `/api/services/${domain}/${service}`, data);
   }

   private async request(method: string, path: string, body?: unknown): Promise<unknown> {
      let response: Response;
      try {
         response = await fetch(new URL(path, this.baseUrl), {
            method,
            headers: {
               Authorization: `Bearer ${this.token}`,
               "Content-Type": "application/json",
            },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(this.timeoutMs),
         });
      } catch (error) {
         throw new HomeAssistantError(`Home Assistant did not answer: ${(error as Error).message}`);
      }
      if (!response.ok) {
         const detail = (await response.text()).slice(0, 200);
         throw new HomeAssistantError(`Home Assistant said ${response.status}: ${detail}`);
      }
      return response.json();
   }

   /** Aliases and rooms are only on the WebSocket API. */
   private readRegistry(entityIds: string[]): Promise<{
      entries: Record<string, RegistryEntry | null>;
      deviceAreas: Record<string, string | undefined>;
      areaNames: Record<string, string>;
   }> {
      const url = new URL("/api/websocket", this.baseUrl);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const requests = [
         { type: "config/entity_registry/get_entries", entity_ids: entityIds },
         { type: "config/device_registry/list" },
         { type: "config/area_registry/list" },
      ];

      return new Promise((resolve, reject) => {
         const socket = new WebSocket(url);
         const results: any[] = [];
         let received = 0;
         const fail = (reason: string) => {
            clearTimeout(timer);
            socket.close();
            reject(new HomeAssistantError(`Home Assistant registry: ${reason}`));
         };
         const timer = setTimeout(() => fail("timed out"), this.timeoutMs);
         socket.onerror = () => fail("connection failed");
         socket.onclose = () => fail("connection closed");
         socket.onmessage = (event) => {
            const message = JSON.parse(String(event.data));
            if (message.type === "auth_required") {
               socket.send(JSON.stringify({ type: "auth", access_token: this.token }));
            } else if (message.type === "auth_invalid") {
               fail("token rejected");
            } else if (message.type === "auth_ok") {
               requests.forEach((request, index) =>
                  socket.send(JSON.stringify({ id: index + 1, ...request })),
               );
            } else if (message.type === "result") {
               if (!message.success) return fail(String(message.error?.message));
               results[message.id - 1] = message.result;
               if (++received < requests.length) return;
               const [entries, devices, areas] = results;
               clearTimeout(timer);
               // Settle before closing, or onclose would reject first.
               resolve({
                  entries,
                  deviceAreas: Object.fromEntries(
                     devices.map((d: any) => [d.id, d.area_id ?? undefined]),
                  ),
                  areaNames: Object.fromEntries(areas.map((a: any) => [a.area_id, a.name])),
               });
               socket.close();
            }
         };
      });
   }
}
