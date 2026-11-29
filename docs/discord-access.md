# What the bot asks Discord for

Checked 2026-11-29 against the code (BACKLOG #27, discord.js 14.28). Update this file whenever you add or drop an intent or permission.

## Gateway intents (`src/index.js`)

| Intent | Privileged | Needed for |
|---|---|---|
| `Guilds` | no | guild, channel and role cache; slash command and button interactions |
| `GuildMembers` | **yes** | `GuildMemberAdd` (welcome DM + greeting, `welcomeUsers/`) and `GuildMemberUpdate` (member-role greeting, `welcomeMember/`) |
| `DirectMessages` | no | DM message events. No tracked handler uses them since `!image` was removed (#25), but the WIP `askForInfos.ts` (`!name` in DMs) does. Drop it if that WIP is dropped. |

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
