import {TrashDate} from "./TrashService";

// When the bot talks about a pickup, counted in days before the pickup day.
// The day before the pickup is the day the bins go out ("Rausstelltag").
export const DAYS_BEFORE = {
    announceBin: 2,
    announceBulky: 7,
    putOut: 1,
} as const

export interface TrashScheduleConfig {
    // Types nobody is asked to confirm (the black bin).
    skipConfirmationTypes: string[]
    // Types announced a week ahead and never confirmed (Sperrmüll).
    bulkyWasteTypes: string[]
}

export interface TodaysTrashMessages {
    announce: TrashDate[]
    remindWithoutButton: TrashDate[]
    askToConfirm: TrashDate[]
}

// Which of the next pickups the bot mentions today, and how.
export function planTrashMessages(
    nextDates: TrashDate[],
    now: Date,
    config: TrashScheduleConfig,
): TodaysTrashMessages {
    const plan: TodaysTrashMessages = {announce: [], remindWithoutButton: [], askToConfirm: []}
    for (const date of nextDates) {
        const days = calendarDaysUntil(date.startDate, now)
        const bulky = config.bulkyWasteTypes.includes(date.type)
        if (days === (bulky ? DAYS_BEFORE.announceBulky : DAYS_BEFORE.announceBin)) {
            plan.announce.push(date)
        } else if (days === DAYS_BEFORE.putOut) {
            const noButton = bulky || config.skipConfirmationTypes.includes(date.type)
            ;(noButton ? plan.remindWithoutButton : plan.askToConfirm).push(date)
        }
    }
    return plan
}

const berlinHour = new Intl.DateTimeFormat('de-DE', {hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Berlin'})
const berlinDay = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Berlin'}) // YYYY-MM-DD

// The bot posts nothing before this hour (Berlin time), so nobody is pinged at night.
export function isPostingTime(now: Date, firstHour: number): boolean {
    const hour = berlinHour.formatToParts(now).find(part => part.type === 'hour')
    return Number(hour?.value) >= firstHour
}

export function berlinDate(date: Date): string {
    return berlinDay.format(date)
}

// Whole calendar days in Berlin from `now` to `day` (tomorrow = 1), independent of
// the time of day and of daylight-saving changes in between.
export function calendarDaysUntil(day: Date, now: Date): number {
    const utcMidnight = (d: Date) => Date.parse(`${berlinDate(d)}T00:00:00Z`)
    return Math.round((utcMidnight(day) - utcMidnight(now)) / 86_400_000)
}

export function announcementText(dates: TrashDate[], now: Date): string {
    return dates
        .map(d => `[Müll] Die Abfuhr von **${d.type}** ist am **${d.timeString()}** in ${calendarDaysUntil(d.startDate, now)} Tagen!`)
        .join('\n')
}

export function reminderText(dates: TrashDate[]): string {
    return dates
        .map(d => `[Müll] Morgen kommt die Abfuhr: **${d.type}**.`)
        .join('\n')
}
