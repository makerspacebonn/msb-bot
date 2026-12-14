import { scheduleJob } from "node-schedule";
import {ActionRowBuilder, ButtonBuilder, ButtonStyle, Client, Interaction, Message, MessageFlags} from "discord.js";
import {TrashDate, TrashService} from "./TrashService";
import {announcementText, berlinDate, isPostingTime, planTrashMessages, reminderText, TrashScheduleConfig} from "./trashSchedule";
import {BaseLogger, Logger} from "pino";

// Production trash settings, used when the bot is not the test bot (S3.3 moves them into the config file).
export const MSB_TRASH_CONFIG = {
    channelId: '600337356712575007', // #allgemein
    guildId: '600336147142410254',
    jobSchedule: "*/10 * * * *", // alle 10 minuten
    reminderLimit: 10,
    skipConfirmationTypes: ['Restabfallbehälter', 'Weihnachtsbäume'], // the space puts neither out; names as parsed from the calendar
    bulkyWasteTypes: ['Sperrmüll'],
    firstPostHour: 9,
}

export class TrashDiscordService {
    client: Client
    conf
    guild
    channel
    job
    logger: Logger
    private actionRequest: any
    actionDone: boolean = false
    currentText: number = 0
    private responses = [
        `Öhm, Du willst auch nur einfach Knöpfe drücken, oder [username]?`,
        `Wenn du oft genug clickst [username], dann fällt Dir vielleicht der Finger ab.`,
        `War klar, dass Du den Knopf drückst [username]. Du weisst halt nichts.`,
        `Lustig [username], genau so hat Skynet angefangen…`,
        `Drück weiter [username], vielleicht kommt ein neuer Highscore dabei raus!`,
        `Wenn du noch dreimal drückst [username], erscheint vielleicht ein Zauberer und gibt dir einen Keks.`,
        `Oh wow, du hast den nutzlosen Knopf gefunden. Herzlichen Glückwunsch, [username]!`,
        `Noch ein paar Mal und du beschwörst entweder einen Müll-Dämon oder Du musst vobeikommen und mal echt den Müll rausstellen,  [username].`,
        `Hmm, Du bist also ein Katzenmensch, [username]: Einfach mal alles antippen, was sich bewegt!`,
        `Glückwunsch [username], du hast das geheime Menü für Leute mit zu viel Langeweile gefunden.`,
        `Hör auf zu drücken, [username]! Knöpfe haben auch Gefühle!`,
        `Super [username], du hast den versteckten Cheat-Code aktiviert! Leider macht er nur, dass ich dich verspotte, Du Buttonista.`,
        `Ich weiss nicht, wie ich es Dir sagen soll, [username], aber Du hast nichts durchs Knopf drücken erreicht`,
        `Warum drückst Du den Knopf noch selbst, [username]? Du könntest es auch mit einem Servo und einem Pi automatisieren, Du faules Stück.`,
        `Herzlichen Glückwunsch, [username]! Du bist gerade zum Müllbeauftragen des Makerspaces geworden. Jetzt komm vorbei und stell den Müll raus.`
    ]
    private trashService: TrashService;

    constructor(client : Client, trashService: TrashService, logger: Logger) {
        this.client = client
        this.trashService = trashService
        this.logger = logger.child({}, {msgPrefix: `[${this.constructor.name}] `})
        this.responses
        const msb = MSB_TRASH_CONFIG
        const config = require('../../msb.config.json');
        if (this.client?.user?.id == '1319391085641994280') {
            this.conf = config.trashInfo
        } else {
            this.conf = msb
        }
        this.guild = this.client.guilds.cache.get(this.conf.guildId)
        this.channel = this.guild.channels.cache.get(this.conf.channelId)
        const informAboutTrash = this.informAboutTrash.bind(this)
        this.job = scheduleJob(`${this.conf.jobSchedule}`, function(){
            informAboutTrash()
        })
    }


    async informAboutTrash(now: Date = new Date()) {
        this.logger.debug('trash task %o', now)
        this.closeYesterdaysRequest(now)
        if (!isPostingTime(now, this.conf.firstPostHour ?? MSB_TRASH_CONFIG.firstPostHour)) return

        const plan = planTrashMessages(await this.trashService.getNextTrashDates(), now, this.scheduleConfig())
        if (plan.announce.length > 0) await this.postOnce(announcementText(plan.announce, now), now)
        if (plan.remindWithoutButton.length > 0) await this.postOnce(reminderText(plan.remindWithoutButton), now)
        await this.askForAction(plan.askToConfirm)
    }

    private scheduleConfig(): TrashScheduleConfig {
        return {
            skipConfirmationTypes: this.conf.skipConfirmationTypes ?? MSB_TRASH_CONFIG.skipConfirmationTypes,
            bulkyWasteTypes: this.conf.bulkyWasteTypes ?? MSB_TRASH_CONFIG.bulkyWasteTypes,
        }
    }

    // The button request belongs to one day; the next day it is closed.
    private closeYesterdaysRequest(now: Date) {
        if (this.actionRequest == null) return
        if (berlinDate(new Date(this.actionRequest.createdTimestamp)) === berlinDate(now)) return
        this.logger.debug("removing old request")
        if (this.actionRequest.components.length > 0) {
            this.actionRequest.edit({
                content: this.actionRequest.content + "\nhat sich wohl niemand gekümmert :(",
                components: []
            })
        }
        this.actionDone = false
        this.actionRequest = null
    }

    // Posts a message unless the bot already posted the same text today
    // (in memory, or found in the channel after a restart).
    private postedToday = {day: '', contents: new Set<string>()}

    private async postOnce(content: string, now: Date) {
        const today = berlinDate(now)
        if (this.postedToday.day !== today) this.postedToday = {day: today, contents: new Set()}
        if (this.postedToday.contents.has(content)) return
        const recent = await this.channel.messages.fetch({ limit: 50 })
        const alreadyThere = Array.from(recent.values()).some((message: Message) =>
            message.author.id === this.guild.members.me.id &&
            message.content === content &&
            berlinDate(new Date(message.createdTimestamp)) === berlinDate(now)
        )
        if (!alreadyThere) await this.channel.send(content)
        this.postedToday.contents.add(content)
    }

    private async askForAction(needsConfirmation: TrashDate[]) {
        if (needsConfirmation.length > 0 && !this.actionDone) {
            const trashTypes = needsConfirmation.map(t => t.type).join(', ')
            this.logger.debug("Today needs to be done something")
            if (this.actionRequest == null) {
                this.sendRequestForAction(trashTypes)
            } else {
                this.bringRequestToFront(trashTypes)
            }
        }
    }

    async bringRequestToFront(trashTypes) {
        const messages = await this.channel.messages.fetch({ limit: 50 })
        const firstThreeMessages = Array.from(messages.values()).splice(0,3)

        let informedInTheLastMessages = false
        for (const message of firstThreeMessages as Message[]) {
            if (message.author.bot && message.content.match(/Hast Du den Müll/i)) {
                informedInTheLastMessages = true
            }
        }
        if (informedInTheLastMessages) return
        for (const messageTuple of messages) {
            let message = messageTuple [1]
            if (message.author.bot && message.content.match(/Hast Du den Müll/i)) {
                try {
                    await message.delete()
                } catch (e) {
                    this.logger.error("delete error", e)
                }
            }
        }
        this.sendRequestForAction(trashTypes)
    }

    async sendRequestForAction(trashTypes: string = null) {
        const firstButton = new ButtonBuilder()
            .setLabel('Hab ich gemacht')
            .setStyle(ButtonStyle.Primary)
            .setCustomId('muell-gemacht');

        const secondButton = new ButtonBuilder()
            .setLabel('Hat jemand anderes gemacht')
            .setStyle(ButtonStyle.Secondary)
            .setCustomId('muell-gemacht-anders');

        const thirdButton = new ButtonBuilder()
            .setLabel('Weiß nicht')
            .setStyle(ButtonStyle.Secondary)
            .setCustomId('muell-gemacht-keine-ahnung');

        const actionRow = new ActionRowBuilder().addComponents(firstButton, secondButton, thirdButton)
        trashTypes = trashTypes ? ` (${trashTypes})` : ''
        this.actionRequest = await this.channel.send({
            content: `**Hast du den Müll rausgestellt?** Denn morgen kommt die Müllabfuhr! ${trashTypes}`,
            components: [actionRow]
        });
    }


    async handleButtonClick(interaction: Interaction) {
        if (!interaction.isButton())  return

        try {
            if (interaction.customId == 'muell-gemacht') {
                await interaction.reply(`**Danke sehr**, für's  Müll rausbringen, **${interaction.user.globalName}**`);
                this.actionRequest.edit({content: this.actionRequest.content + "\nDone ✔", components: []})
                this.actionDone = true
            } else if (interaction.customId == 'muell-gemacht-anders') {
                await interaction.reply("**Danke sehr**, für's  Müll rausbringen, wer immer es auch gemacht hat.");
                this.actionRequest.edit({content: this.actionRequest.content + "\nDone ✔", components: []})
                this.actionDone = true
            } else if (interaction.customId == 'muell-gemacht-keine-ahnung') {
                const responses = [
                    `Öhm, Du willst auch nur einfach Knöpfe drücken, oder ${interaction.user.globalName}?`,
                    `Wenn du oft genug clickst ${interaction.user.globalName}, dann fällt Dir vielleicht der Finger ab.`,
                    `War klar, dass Du den Knopf drückst ${interaction.user.globalName}. Du weisst halt nichts.`,
                    `Lustig ${interaction.user.globalName}, genau so hat Skynet angefangen…`,
                    `Drück weiter ${interaction.user.globalName}, vielleicht kommt ein neuer Highscore dabei raus!`,
                    `Wenn du noch dreimal drückst ${interaction.user.globalName}, erscheint vielleicht ein Zauberer und gibt dir einen Keks.`,
                    `Oh wow, du hast den nutzlosen Knopf gefunden. Herzlichen Glückwunsch, ${interaction.user.globalName}!`,
                    `Noch ein paar Mal und du beschwörst entweder einen Müll-Dämon oder Du musst vobeikommen und mal echt den Müll rausstellen,  ${interaction.user.globalName}.`,
                    `Hmm, Du bist also ein Katzenmensch, ${interaction.user.globalName}: Einfach mal alles antippen, was sich bewegt!`,
                    `Glückwunsch ${interaction.user.globalName}, du hast das geheime Menü für Leute mit zu viel Langeweile gefunden.`,
                    `Hör auf zu drücken, ${interaction.user.globalName}! Knöpfe haben auch Gefühle!`,
                    `Super ${interaction.user.globalName}, du hast den versteckten Cheat-Code aktiviert! Leider macht er nur, dass ich dich verspotte, Du Buttonista.`,
                    `Ich weiss nicht, wie ich es Dir sagen soll, ${interaction.user.globalName}, aber Du hast nichts durchs Knopf drücken erreicht`,
                    `Warum drückst Du den Knopf noch selbst, ${interaction.user.globalName}? Du könntest es auch mit einem Servo und einem Pi automatisieren, Du faules Stück.`,
                    `Herzlichen Glückwunsch, ${interaction.user.globalName}! Du bist gerade zum Müllbeauftragen des Makerspaces geworden. Jetzt komm vorbei und stell den Müll raus.`
                ]
                const response = responses[this.currentText]
                this.currentText = (this.currentText + 1) % responses.length
                await interaction.reply({
                    content: response,
                    flags: MessageFlags.Ephemeral
                })
            }
        } catch (e) {

        }
    }
}

