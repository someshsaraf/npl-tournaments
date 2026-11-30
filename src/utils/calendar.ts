/**
 * "Add to calendar": a standard .ics file (opens in Apple Calendar, Google
 * Calendar, Outlook…) built in the browser — no calendar account, nothing
 * sent anywhere. Times are written as local "floating" times, so 17:00 on
 * the schedule is 17:00 on the phone.
 */

export interface CalendarEvent {
  /** Stable id, so adding the same match again updates it instead of duplicating. */
  uid: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  time: string;
  minutes: number;
  location?: string;
  description?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Escape text for an iCalendar value. */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lines longer than 75 octets are folded (continuation lines start with a space). */
function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > 75) {
      out.push(cur);
      cur = ' ';
      bytes = 1;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n');
}

function stamp(date: string, minutesFromMidnight: number): string {
  const d = new Date(`${date}T00:00:00`);
  d.setMinutes(minutesFromMidnight);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}

export function buildIcs(events: CalendarEvent[], calendarName: string): string {
  const now = new Date();
  const dtstamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//community-sports//schedule//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(calendarName)}`];
  for (const e of events) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(e.time);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || !m) continue;
    const start = Number(m[1]) * 60 + Number(m[2]);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${stamp(e.date, start)}`,
      `DTEND:${stamp(e.date, start + e.minutes)}`,
      `SUMMARY:${esc(e.title)}`,
      ...(e.location ? [`LOCATION:${esc(e.location)}`] : []),
      ...(e.description ? [`DESCRIPTION:${esc(e.description)}`] : []),
      'BEGIN:VALARM',
      'TRIGGER:-PT30M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(e.title)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Hand the file to the phone/computer — on phones this opens "Add to Calendar". */
export function downloadIcs(events: CalendarEvent[], fileName: string, calendarName: string): void {
  const blob = new Blob([buildIcs(events, calendarName)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.ics') ? fileName : `${fileName}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
