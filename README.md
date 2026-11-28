# home-bot

Control [Home Assistant](https://www.home-assistant.io/) by chatting in a Discord channel.
[Jev](https://typesafe.ai), TypeSafe's decision model, works out which command a message means.
Plain code decides whether to run it, ask you, or do nothing. No language model generates text
or chooses actions.

```
Discord channel ──> home-bot ──> Jev (via OpenRouter): which command? is it one at all?
                       │
                       ├── clear      ──> Home Assistant, then reply with the new state
                       ├── unclear    ──> buttons, and run the one you tap
                       └── otherwise  ──> reply, change nothing
```

## What it does

| You type                                             | What happens                                  |
| ---------------------------------------------------- | --------------------------------------------- |
| `turn off the lamp`                                  | runs, and replies with the device's new state |
| `set the AC to 22`                                   | runs with that number                         |
| `set the AC temperature`                             | value buttons                                 |
| `turn it off`                                        | one button per likely device                  |
| `turn off the light` (you have two)                  | buttons: which light                          |
| `make the fan turbo`, if Jev is unsure               | **Confirm** or **Cancel**                     |
| `where are the lights?`                              | each light's room and state                   |
| `what devices are there?`                            | every listed device, by room                  |
| `turn off the light and the AC`                      | buttons: which first                          |
| `don't turn off the AC`, `turn it off in 10 minutes` | nothing changes                               |
| `thanks`                                             | nothing changes                               |

Buttons work once, expire after 5 minutes, and run without asking Jev again. The bot listens to
one user in one channel.

### Supported devices

| Domain         | Commands                                                                  |
| -------------- | ------------------------------------------------------------------------- |
| `light`        | on, off, brightness, brighter, dimmer, white temperature, colour, effects |
| `climate`      | on, off, temperature, warmer, cooler, mode, fan speed, preset             |
| `media_player` | on, off, play, pause, stop, next, previous, volume, mute                  |
| `switch`       | on, off                                                                   |

Only what each entity reports as supported is offered. All of these can also be asked about.

## Setup

You need Docker on a machine that can reach Home Assistant, a Discord server, and an
[OpenRouter](https://openrouter.ai) account.

### 1. Home Assistant

1. Add a user for the bot (**Settings → People → Add person → Allow login**), not an
   administrator.
2. Signed in as that user, open the profile, then **Security → Long-lived access tokens**, and
   create one.
3. Give your devices clear names, rooms and aliases. The bot matches messages against them.

### 2. Discord

1. In the [developer portal](https://discord.com/developers/applications), create an
   application. Under **Bot**, turn on **Message Content Intent** and copy the token.
2. Under **OAuth2 → URL Generator**, choose the `bot` scope with **View Channels**, **Send
   Messages** and **Read Message History**, then open the URL to add the bot.
3. Create a private channel and add the bot to it.
4. With **Developer Mode** on, copy the channel ID and your user ID.

### 3. OpenRouter

Create an API key. A key of its own with a small credit limit is easy to track and revoke.

### 4. Configure and run

```sh
git clone https://github.com/Varshneyabhushan/home-bot.git
cd home-bot
cp sample.env .env        # then edit it

mkdir -m 700 secrets      # or any folder, named in SECRETS_PATH
(umask 077; cat > secrets/ha-token)        # paste, Enter, Ctrl-D
(umask 077; cat > secrets/discord-token)
(umask 077; cat > secrets/jev-key)

docker compose up -d --build
docker compose logs -f
```

## Dry run

See what messages would do. This asks Jev (and costs credit) but touches no device:

```sh
docker compose run --rm home-bot node dist/preview.js "turn it off" "set the AC to 24"
```

## Settings

Set in `.env`. `HA_URL`, `HA_ENTITIES`, `DISCORD_CHANNEL_ID`, `DISCORD_USER_ID`, `JEV_MODEL`,
`SECRETS_PATH`, `PUID` and `PGID` are described in [sample.env](sample.env). The rest are
optional:

| Variable           | Default | Meaning                                                                |
| ------------------ | ------- | ---------------------------------------------------------------------- |
| `IGNORE_BELOW`     | 0.3     | below this chance of being about a device, do nothing                  |
| `COMMAND_AT_LEAST` | 0.7     | needed on the same question to run a change unasked                    |
| `RUN_AT_LEAST`     | 0.7     | how likely the top command must be                                     |
| `RUN_MARGIN`       | 0.25    | how far ahead of the second it must be                                 |
| `FLAG_AT_LEAST`    | 0.5     | when a message counts as delayed, negated, multiple or naming a device |
| `SUGGEST_AT_LEAST` | 0.05    | less likely commands get no button                                     |
| `MAX_SUGGESTIONS`  | 4       | most command buttons                                                   |
| `CHOICE_MINUTES`   | 5       | how long buttons work                                                  |
| `SETTLE_MS`        | 2000    | wait before reading a device's new state                               |
| `LOG_LEVEL`        | info    |                                                                        |

Each message is logged with Jev's probabilities and the decision. Read those before changing a
threshold.

## Privacy

Each message is **one request** to Jev, with no history. It contains:

- the message;
- for each device in `HA_ENTITIES`: its name, type, aliases, room and possible commands.

It does not contain device states, entity IDs or anything about unlisted entities. The request
goes through OpenRouter to TypeSafe, so check their data retention terms. The bot's logs hold
your messages.

A non-admin Home Assistant user can still control any entity, so treat the token accordingly.
`HA_ENTITIES` is what limits the bot.

## Limits

- It does not know which room you are in. Name the device or room, or tap a button.
- No timers, schedules, conditions or follow-ups ("and make it dimmer").
- Numbers must be written as digits.
- Pending buttons are forgotten on restart.
- With 8 devices, a request was about 4,500 tokens and took about 0.5 s. Cost grows with the
  number of commands, and Jev accepts at most 255 choices.

## Development

Node 22.

```sh
npm install
npm test
npm run typecheck
npm run format
```

To run on another machine over SSH, set `DEPLOY_HOST` in `.env` and use `deploy/deploy.sh up`.

| Path                    | Holds                                              |
| ----------------------- | -------------------------------------------------- |
| `src/entities/command/` | what each device can do, and the rules that decide |
| `src/useCases/`         | handle a message, pick an option, cancel, preview  |
| `src/integrations/`     | Home Assistant and Jev clients                     |
| `src/adapters/`         | Discord and the dry-run command line               |

Layer rules are enforced by `tests/architecture.test.ts`. The reasons behind the behaviour are in
[docs/DECISIONS.md](docs/DECISIONS.md).

Not affiliated with Home Assistant, Discord, OpenRouter or TypeSafe.

## License

[MIT](LICENSE)
