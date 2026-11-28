import { catalogFor } from "../../entities/command/catalog";
import { decide, Decision, Thresholds } from "../../entities/command/decide";
import { HomeAssistant } from "../../integrations/HomeAssistant";
import { CommandJudge, JudgeResult } from "../../integrations/Jev";

export interface Interpretation extends JudgeResult {
   decision: Decision;
   /** The likeliest commands, for logs and tuning. */
   top: { id: string; probability: number }[];
}

export async function interpret(
   message: string,
   dependencies: {
      homeAssistant: HomeAssistant;
      judge: CommandJudge;
      entityIds: string[];
      thresholds: Thresholds;
   },
): Promise<Interpretation> {
   const { homeAssistant, judge, entityIds, thresholds } = dependencies;
   const devices = await homeAssistant.getDevices(entityIds);
   const commands = catalogFor(devices);
   const result = await judge.judge(message, devices, commands);
   const top = Object.entries(result.judgement.commands)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([id, probability]) => ({ id, probability }));
   return { ...result, top, decision: decide(message, result.judgement, commands, thresholds) };
}
