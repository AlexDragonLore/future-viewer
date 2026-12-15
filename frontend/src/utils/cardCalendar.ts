// Pick a morning inside the next UTC allowance window, even west of UTC
// where the reset itself happens in the afternoon or evening.
export function morningAfter(reset: Date): Date {
  const local = new Date(reset)
  local.setHours(9, 0, 0, 0)
  if (local < reset) local.setDate(local.getDate() + 1)
  return local
}

function stamp(date: Date) {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, '')
}

// One private, user-initiated calendar import. Never include a question,
// account identifier, referral parameters or the guest continuation ticket.
export function cardCalendar(start: Date) {
  const end = new Date(start.getTime() + 5 * 60_000)
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Future Viewer//Card of the Day//RU',
    'BEGIN:VEVENT',
    `UID:card-${stamp(start)}@alex-taro.ru`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    'SUMMARY:Пять минут для себя',
    'CLASS:PRIVATE',
    'TRANSP:TRANSPARENT',
    `URL:${window.location.origin}/`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}
