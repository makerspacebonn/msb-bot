import {
    ApplicationCommandData,
    ChatInputCommandInteraction,
    Client,
    GuildMemberRoleManager,
    Interaction, InteractionContextType,
    MessageFlags,
    SlashCommandBuilder
} from "discord.js";
import {CommandHandler} from "../../DiscordHandler/DiscordHandler";
import {drizzle} from "drizzle-orm/node-postgres";
import * as schema from "../../db/schema";
import {eq, and, isNull} from "drizzle-orm";
import {NodePgDatabase} from "drizzle-orm/node-postgres/driver";
import {AttemptLimiter, codeMatches, parseEnteredCode} from "../../Services/memberCodeFormat";
const appConfig = require('../../../msb.config')

export class MembercodeCommandHandler implements CommandHandler {

    command = new SlashCommandBuilder()
        .setName('membercode')
        .setDescription('Enter your member code and instantly get accepted as full makerspace member in discord')
        .setDescriptionLocalizations({
            "de": "Gib Deinen Mitgliedscode ein und erhalte sofort Zugriff auf den internen Bereich"
        })
        .setContexts([
            InteractionContextType.Guild
        ])
        .addStringOption(option =>
            option.setName('code')
                .setDescription('the code')
                .setRequired(true)
        ).toJSON() as ApplicationCommandData


    // Failed attempts per person, so codes can't be guessed (S1.1).
    private limiter = new AttemptLimiter()

    async run(client: Client, interaction: Interaction): Promise<void> {
        if (!interaction.isChatInputCommand()) return
        const command = new MembercodeCommand({interaction, limiter: this.limiter})
        await command
            .showUserThatWeAreProcessing()
            .validateIfAlreadyMember()
            .refuseWhenTooManyFailures()
            .validateEnteredCode()
            .validateThatCodeExistsAndHasntBeenUsed()
            .claimCode()
            .assignMemberRole()
            .informUserAboutSuccess()
            .informAboutErrors()
    }

    getName(): string {
        return this.command.name
    }
}

class ValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "ValidationError";
    }
}

// A wrong, unknown or already used code: counts towards the attempt limit.
class FailedAttempt extends ValidationError {}

class MembercodeCommand {
    private promise: Promise<any>;
    private interaction: ChatInputCommandInteraction;
    private db: NodePgDatabase<typeof import("../../db/schema")>;
    private limiter: AttemptLimiter;

    constructor({interaction, limiter}: { interaction: ChatInputCommandInteraction, limiter: AttemptLimiter }) {
        this.interaction = interaction
        this.limiter = limiter
        this.promise = Promise.resolve();
        this.db = drizzle(process.env.DATABASE_URL, {schema});
    }

    showUserThatWeAreProcessing() : this {
        this.promise = this.promise.then(() => {
            return this.interaction.deferReply({flags: MessageFlags.Ephemeral})
        })
        return this
    }

    validateIfAlreadyMember() : this {
        this.promise = this.promise.then(() => {
            if(this.interaction.member.roles instanceof GuildMemberRoleManager && this.interaction.member.roles.cache.has(appConfig.membercodes.roleId)) {
                throw new ValidationError('Du bist doch schon Mitglied. Hör auf rumzuspielen und bastel lieber was für den MakerSpacce.')
            }
        })
        return this
    }


    refuseWhenTooManyFailures() : this {
        this.promise = this.promise.then(() => {
            if (this.limiter.isBlocked(this.interaction.user.id, new Date())) {
                console.warn(`membercode: too many failed attempts, refused user ${this.interaction.user.id}`)
                throw new ValidationError('Das waren zu viele falsche Codes. Bitte versuch es in einer Stunde noch einmal.')
            }
        })
        return this
    }

    validateEnteredCode() : this {
        this.promise = this.promise.then(() => {
            const code = this.interaction.options.getString('code')
            const entered = parseEnteredCode(code)
            if (!entered) {
                throw new FailedAttempt(`Der Code **${code}** ist ungueltig.`)
            }
            return {entered, code}
        })
        return this
    }

    informAboutErrors() {
        this.promise.catch((error: Error) => {
            if (error instanceof FailedAttempt) {
                this.limiter.recordFailure(this.interaction.user.id, new Date())
            }
            if (error instanceof ValidationError) {
                this.interaction.editReply({content: error.message})
                return
            }
            this.interaction.editReply({content: "Ein Fehler ist aufgetreten. Sorry, keine Ahnung, was da passiert ist."})
            console.error(error)
        })

    }

    validateThatCodeExistsAndHasntBeenUsed() {
        this.promise = this.promise.then(async ({entered, code}) => {
            const memberCode = await this.db.query.memberCodesTable.findFirst({where: (codes) =>
                and(
                    eq(codes.id, entered.id),
                    eq(codes.guildId, this.interaction.guild.id)
                )
            })
            if (!memberCode || !codeMatches(memberCode.code, entered)) {
                throw new FailedAttempt(`Den Code **${code}** haben wir leider nicht gefunden.`);
            }

            if(memberCode.userId) {
                throw new FailedAttempt(`Der Code **${code}** wurde bereits verwendet.`);
            }
            return memberCode

        })
        return this
    }

    // Atomically claim the code: the `user_id IS NULL` guard makes the
    // check-and-set a single statement, so two concurrent redemptions of the
    // same code cannot both succeed.
    claimCode() {
        this.promise = this.promise.then(async (memberCode) => {
            const claimed = await this.db.update(schema.memberCodesTable)
                .set({userId: this.interaction.user.id, usedAt: new Date()})
                .where(and(
                    eq(schema.memberCodesTable.id, memberCode.id),
                    eq(schema.memberCodesTable.guildId, this.interaction.guild.id),
                    isNull(schema.memberCodesTable.userId),
                ))
                .returning({id: schema.memberCodesTable.id})
            if (claimed.length === 0) {
                throw new ValidationError(`Der Code wurde bereits verwendet.`);
            }
            return memberCode
        })
        return this
    }

    // Release a claimed code again, e.g. when the role could not be assigned.
    private async releaseCode(memberCode: { id: number }) {
        try {
            await this.db.update(schema.memberCodesTable)
                .set({userId: null, usedAt: null})
                .where(and(
                    eq(schema.memberCodesTable.id, memberCode.id),
                    eq(schema.memberCodesTable.userId, this.interaction.user.id),
                ))
        } catch (e) {
            console.error("failed to release member code", memberCode.id, e)
        }
    }

    assignMemberRole() {
        this.promise = this.promise.then(async (memberCode) => {
            try {
                const member = await this.interaction.guild.members.fetch(this.interaction.user.id)
                await member.roles.add(appConfig.membercodes.roleId)
            } catch (e) {
                console.error(e)
                await this.releaseCode(memberCode)
                throw new ValidationError(`Sorry, ich darf Dich gar nicht freischalten. Vielleicht erlaubt mir das ja irgendwann jemand. solange sprich doch einfach <@689378839478009856> oder <@660471943866220544> an.`)
            }
            return memberCode
        })
        return this
    }

    informUserAboutSuccess() {
        this.promise = this.promise.then(() => {
            this.interaction.editReply({content: `**Willkommen im Mitgliederbereich, <@${this.interaction.user.id}>!**\nAb nun solltest Du den internen Bereich mit allen Kanälen sehen können, wie zum Beispiel <#${appConfig.membercodes.exampleInternalChannelId}>. \nWeitere Infos schicke ich Dir per DM.`});
        })
        return this
    }
}
