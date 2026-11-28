import {
   ActionRowBuilder,
   ButtonBuilder,
   ButtonStyle,
   Client,
   Events,
   GatewayIntentBits,
   Interaction,
   Message,
   MessageFlags,
} from "discord.js";
import { Logger } from "pino";
import { CancelChoiceUseCase } from "../../useCases/cancelChoice";
import { ChooseOptionUseCase } from "../../useCases/chooseOption";
import { ChoiceExpiredError } from "../../useCases/chooseOption/errors";
import { HandleMessageUseCase } from "../../useCases/handleMessage";
import {
   HomeAssistantError,
   InvalidHandleMessageInputError,
   JevError,
} from "../../useCases/handleMessage/errors";
import { render, Reply } from "./render";

export interface DiscordOptions {
   token: string;
   channelId: string;
   userId: string;
}

const STYLES = {
   option: ButtonStyle.Primary,
   confirm: ButtonStyle.Success,
   cancel: ButtonStyle.Secondary,
};

function components({ buttons }: Reply) {
   const rows = [];
   // A Discord row holds at most five buttons.
   for (let start = 0; start < buttons.length; start += 5) {
      rows.push(
         new ActionRowBuilder<ButtonBuilder>().addComponents(
            buttons
               .slice(start, start + 5)
               .map((button) =>
                  new ButtonBuilder()
                     .setCustomId(button.id)
                     .setLabel(button.label)
                     .setStyle(STYLES[button.style]),
               ),
         ),
      );
   }
   return rows;
}

/** One user in one channel. Everything else is silently ignored. */
export class DiscordAdapter {
   private readonly client = new Client({
      intents: [
         GatewayIntentBits.Guilds,
         GatewayIntentBits.GuildMessages,
         GatewayIntentBits.MessageContent,
      ],
      allowedMentions: { parse: [], repliedUser: false },
   });

   constructor(
      private readonly options: DiscordOptions,
      private readonly handleMessage: HandleMessageUseCase,
      private readonly chooseOption: ChooseOptionUseCase,
      private readonly cancelChoice: CancelChoiceUseCase,
      private readonly logger: Logger,
   ) {}

   async start(): Promise<void> {
      this.client.once(Events.ClientReady, (client) =>
         this.logger.info({ bot: client.user.tag }, "listening on Discord"),
      );
      this.client.on(Events.Error, (error) => this.logger.error({ error }, "Discord error"));
      this.client.on(Events.MessageCreate, (message) => this.guard(this.onMessage(message)));
      this.client.on(Events.InteractionCreate, (interaction) =>
         this.guard(this.onInteraction(interaction)),
      );
      await this.client.login(this.options.token);
   }

   async stop(): Promise<void> {
      await this.client.destroy();
   }

   private guard(work: Promise<void>): void {
      work.catch((error) => this.logger.error({ error }, "could not answer on Discord"));
   }

   private allowed(userId: string, channelId: string | null): boolean {
      return userId === this.options.userId && channelId === this.options.channelId;
   }

   private async onMessage(message: Message): Promise<void> {
      if (!this.allowed(message.author.id, message.channelId) || !message.content.trim()) return;
      if (message.channel.isSendable()) await message.channel.sendTyping();

      let reply: Reply;
      try {
         reply = render(await this.handleMessage.execute({ message: message.content }));
      } catch (error) {
         reply = this.failure(error);
      }
      await message.reply({ content: reply.text, components: components(reply) });
   }

   private async onInteraction(interaction: Interaction): Promise<void> {
      if (!interaction.isButton()) return;
      if (!this.allowed(interaction.user.id, interaction.channelId)) {
         await interaction.reply({
            content: "These buttons aren't yours.",
            flags: MessageFlags.Ephemeral,
         });
         return;
      }
      const [action, choiceId, index] = interaction.customId.split(":");
      // Discord wants an answer within three seconds; this also stops the button spinning.
      await interaction.deferUpdate();

      let reply: Reply;
      try {
         if (action === "cancel") {
            this.cancelChoice.execute({ choiceId });
            reply = { text: "Cancelled.", buttons: [] };
         } else {
            // The buttons go first, so the same message can't be tapped twice.
            await interaction.editReply({ components: [] });
            reply = render(await this.chooseOption.execute({ choiceId, index: Number(index) }));
         }
      } catch (error) {
         reply = this.failure(error);
      }
      await interaction.editReply({ content: reply.text, components: components(reply) });
   }

   private failure(error: unknown): Reply {
      const text = (() => {
         if (error instanceof ChoiceExpiredError) return error.message;
         if (error instanceof InvalidHandleMessageInputError) {
            return "That message is too long for me.";
         }
         if (error instanceof JevError || error instanceof HomeAssistantError) {
            this.logger.warn({ error: error.message }, "dependency failed");
            return `⚠️ ${error.message.slice(0, 300)}`;
         }
         this.logger.error({ error }, "unexpected error");
         return "⚠️ Something went wrong. It's in the logs.";
      })();
      return { text, buttons: [] };
   }
}
