# What the bot asks Discord for

Checked 2026-11-29 against the code (BACKLOG #27, discord.js 14.28). Update this file whenever you add or drop an intent or permission.

## Gateway intents (`src/index.js`)

| Intent | Privileged | Needed for |
|---|---|---|
| `Guilds` | no | guild, channel and role cache; slash command and button interactions |
| `GuildMembers` | **yes** | `GuildMemberAdd` (welcome DM + greeting, `welcomeUsers/`) and `GuildMemberUpdate` (member-role greeting, `welcomeMember/`) |
| `DirectMessages` | no | DM message events. No handler reads DMs since `!image` (#25) and the WIP `askForInfos.ts` (deleted 2026-12-15) are gone. Kept on purpose (Falk, 2026-12-15): the welcome flow sends DMs. Sending a DM does not need this intent; it only delivers incoming DM events. |

Dropped in #27:
- `GuildPresences` (privileged): its only handler wrote a trace log.
- `MessageContent` (privileged): only the conversation export (#26) read other people's message text. The bot still reads the text of its **own** messages (trash reminders in `trashDiscordService.ts`) and of DMs. Discord delivers both without this intent.
- `GuildMessages`: no handler listens to guild messages. The trash service reads its channel through REST (`channel.messages.fetch`), which needs no intent.

## Developer Portal → Bot → Privileged Gateway Intents
- Presence Intent: **off**
- Server Members Intent: **on**
- Message Content Intent: **off**

## Server permissions the bot role needs
| Permission | Needed for |
|---|---|
| View Channel, Send Messages | trash reminders, space state, welcome greeting |
| Read Message History | trash service looks back at its own reminders |
| Add Reactions | 👋 on the member greeting |
| Manage Roles | `/membercode` gives the member role; the bot's role must sit above it |

The bot does not need Manage Messages: it only deletes and edits its own messages. Slash commands need the `applications.commands` scope.
