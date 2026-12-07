import { createHash, randomUUID } from 'node:crypto';

const WINDOWS_TZ_MAP = {
  'pacific standard time': 'America/Los_Angeles',
  'mountain standard time': 'America/Denver',
  'us mountain standard time': 'America/Phoenix',
  'central standard time': 'America/Chicago',
  'eastern standard time': 'America/New_York',
  'alaskan standard time': 'America/Anchorage',
  'hawaiian standard time': 'Pacific/Honolulu',
  'atlantic standard time': 'America/Halifax',
  'gmt standard time': 'Europe/London',
  'greenwich standard time': 'Atlantic/Reykjavik',
  'w. europe standard time': 'Europe/Berlin',
  'central europe standard time': 'Europe/Budapest',
  'romance standard time': 'Europe/Paris',
  'tokyo standard time': 'Asia/Tokyo',
  'aus eastern standard time': 'Australia/Sydney',
  'new zealand standard time': 'Pacific/Auckland',
  'utc': 'UTC',
  'coordinated universal time': 'UTC'
};

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export function normalizeTimeZone(tz, fallback = 'America/Los_Angeles') {
  const raw = String(tz || '').trim().replace(/^["']|["']$/g, '');
  if (!raw) return fallback;
  const mapped = WINDOWS_TZ_MAP[raw.toLowerCase()] || raw;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: mapped });
    return mapped;
  } catch {
    return fallback;
  }
}

function getPartsInZone(dateObj, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  const map = {};
  for (const p of fmt.formatToParts(dateObj)) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hh = map.hour === '24' ? '00' : map.hour;
  return {
    y: Number(map.year),
    m: Number(map.month),
    d: Number(map.day),
    hh: Number(hh),
    mi: Number(map.minute),
    ss: Number(map.second),
    isoDate: `${map.year}-${map.month}-${map.day}`,
    isoTime: `${hh}:${map.minute}`
  };
}

function zonedWallToUtcDate(y, m, d, hh, mi, ss, sourceTz) {
  const targetWallMs = Date.UTC(y, m - 1, d, hh, mi, ss);
  let guessMs = targetWallMs;
  for (let i = 0; i < 2; i++) {
    const p = getPartsInZone(new Date(guessMs), sourceTz);
    const seenMs = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mi, p.ss);
    guessMs += (targetWallMs - seenMs);
  }
  return new Date(guessMs);
}

function addDaysISO(iso, delta) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function parseICSParamDate(val, tzParam, targetTimeZone, calendarDefaultTz) {
  if (!val) return null;
  const m = String(val).trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/i);
  if (!m) return null;
  const [, ys, ms, ds, hhs, mis, sss, isZ] = m;
  const y = Number(ys), mo = Number(ms), d = Number(ds);

  if (!hhs) {
    return { date: `${ys}-${ms}-${ds}`, time: '', allDay: true };
  }
  const hh = Number(hhs), mi = Number(mis || '0'), ss = Number(sss || '0');

  if (isZ) {
    const utcDate = new Date(Date.UTC(y, mo - 1, d, hh, mi, ss));
    const out = getPartsInZone(utcDate, targetTimeZone);
    return { date: out.isoDate, time: out.isoTime, allDay: false };
  }

  if (tzParam) {
    const srcTz = normalizeTimeZone(tzParam, targetTimeZone);
    const utcDate = zonedWallToUtcDate(y, mo, d, hh, mi, ss, srcTz);
    const out = getPartsInZone(utcDate, targetTimeZone);
    return { date: out.isoDate, time: out.isoTime, allDay: false };
  }

  if (calendarDefaultTz) {
    const srcTz = normalizeTimeZone(calendarDefaultTz, targetTimeZone);
    const utcDate = zonedWallToUtcDate(y, mo, d, hh, mi, ss, srcTz);
    const out = getPartsInZone(utcDate, targetTimeZone);
    return { date: out.isoDate, time: out.isoTime, allDay: false };
  }

  return { date: `${ys}-${ms}-${ds}`, time: `${hhs}:${mis}`, allDay: false };
}

function unescapeICS(val) {
  return String(val || '')
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

export function parseICS(icsText, {
  memberId = null,
  subId = null,
  targetTimeZone = 'America/Los_Angeles',
  windowPastDays = 90,
  windowFutureDays = 365
} = {}) {
  const safeTargetTz = normalizeTimeZone(targetTimeZone, 'America/Los_Angeles');
  const unfolded = String(icsText || '').replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  let calendarName = '';
  let calendarTz = '';
  const stack = [];
  let cur = null;
  const rawEvents = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (line.toUpperCase().startsWith('BEGIN:')) {
      const comp = line.slice(6).trim().toUpperCase();
      stack.push(comp);
      if (comp === 'VEVENT' && stack.length === 2) {
        cur = { exdates: [] };
      }
      continue;
    }

    if (line.toUpperCase().startsWith('END:')) {
      const comp = line.slice(4).trim().toUpperCase();
      if (comp === 'VEVENT' && cur && stack[stack.length - 1] === 'VEVENT') {
        rawEvents.push(cur);
        cur = null;
      }
      stack.pop();
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const keyPart = line.slice(0, colonIdx);
    const val = line.slice(colonIdx + 1);
    const [rawProp, ...paramParts] = keyPart.split(';');
    const prop = rawProp.trim().toUpperCase();
    const params = {};
    for (const p of paramParts) {
      const eq = p.indexOf('=');
      if (eq > 0) params[p.slice(0, eq).trim().toUpperCase()] = p.slice(eq + 1).trim();
    }

    const topComp = stack[stack.length - 1];

    if (topComp === 'VCALENDAR') {
      if (prop === 'X-WR-CALNAME' || (prop === 'NAME' && !calendarName)) {
        calendarName = unescapeICS(val).trim();
      } else if (prop === 'X-WR-TIMEZONE') {
        calendarTz = val.trim();
      }
      continue;
    }

    // Strictly ignore VALARM, VTIMEZONE, STANDARD, DAYLIGHT, etc.
    if (topComp !== 'VEVENT' || !cur) continue;

    if (prop === 'UID') cur.uid = val.trim();
    else if (prop === 'RECURRENCE-ID') cur.recurrenceId = val.trim();
    else if (prop === 'STATUS') cur.status = val.trim().toUpperCase();
    else if (prop === 'SUMMARY') cur.summary = unescapeICS(val).trim();
    else if (prop === 'LOCATION') cur.location = unescapeICS(val).trim();
    else if (prop === 'DESCRIPTION') cur.description = unescapeICS(val).trim();
    else if (prop === 'RRULE') cur.rrule = val.trim();
    else if (prop === 'DTSTART') cur.dtstart = { val: val.trim(), tzid: params.TZID || '' };
    else if (prop === 'DTEND') cur.dtend = { val: val.trim(), tzid: params.TZID || '' };
    else if (prop === 'EXDATE') {
      for (const item of val.split(',')) {
        const parsedEx = parseICSParamDate(item.trim(), params.TZID || '', safeTargetTz, calendarTz);
        if (parsedEx?.date) cur.exdates.push(parsedEx.date);
      }
    }
  }

  const todayIso = getPartsInZone(new Date(), safeTargetTz).isoDate;
  const minIso = windowPastDays != null ? addDaysISO(todayIso, -windowPastDays) : null;
  const maxIso = windowFutureDays != null ? addDaysISO(todayIso, windowFutureDays) : null;

  const events = [];
  rawEvents.forEach((v, idx) => {
    if (!v.summary || !v.dtstart?.val) return;
    if (v.status === 'CANCELLED') return;

    const start = parseICSParamDate(v.dtstart.val, v.dtstart.tzid, safeTargetTz, calendarTz);
    if (!start) return;
    const end = v.dtend?.val ? parseICSParamDate(v.dtend.val, v.dtend.tzid, safeTargetTz, calendarTz) : null;

    let endDate = start.date;
    let endTime = '';
    if (start.allDay) {
      if (end?.date && end.date > start.date) {
        const inclusiveEnd = addDaysISO(end.date, -1);
        endDate = inclusiveEnd >= start.date ? inclusiveEnd : start.date;
      }
    } else if (end) {
      endTime = end.time;
      if (end.date > start.date && end.time > '00:00') {
        endDate = end.date;
      } else if (end.date > start.date && end.time === '00:00') {
        const inclusiveEnd = addDaysISO(end.date, -1);
        endDate = inclusiveEnd >= start.date ? inclusiveEnd : start.date;
      }
    }

    let repeat = 'none';
    let byDay = null;
    let until = '';
    if (v.rrule) {
      const ruleMap = {};
      for (const part of v.rrule.split(';')) {
        const eq = part.indexOf('=');
        if (eq > 0) ruleMap[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).toUpperCase();
      }
      const freq = ruleMap.FREQ || '';
      const interval = Number(ruleMap.INTERVAL || '1');
      if (freq === 'DAILY') repeat = 'daily';
      else if (freq === 'WEEKLY') repeat = interval === 2 ? 'biweekly' : 'weekly';
      else if (freq === 'MONTHLY') repeat = 'monthly';

      if (ruleMap.BYDAY && (repeat === 'weekly' || repeat === 'biweekly')) {
        const days = ruleMap.BYDAY.split(',')
          .map(tok => DAY_CODES.indexOf(tok.replace(/^[+-]?\d+/, '')))
          .filter(n => n >= 0);
        if (days.length) byDay = days;
      }

      if (ruleMap.UNTIL) {
        const parsedUntil = parseICSParamDate(ruleMap.UNTIL, '', safeTargetTz, calendarTz);
        if (parsedUntil?.date) until = parsedUntil.date;
      }
    }

    // Window filter to keep large personal calendars fast while preserving recurring series
    if (repeat === 'none') {
      if (minIso && endDate < minIso) return;
      if (maxIso && start.date > maxIso) return;
    } else if (until && minIso && until < minIso) {
      return;
    }

    const stableKey = `${subId || 'file'}:${v.uid || idx}:${v.recurrenceId || ''}:${start.date}`;
    const hash = createHash('sha1').update(stableKey).digest('hex').slice(0, 12);

    const evt = {
      id: `ev_ics_${hash}`,
      title: v.summary,
      date: start.date,
      endDate: endDate !== start.date ? endDate : undefined,
      startTime: start.time,
      endTime,
      allDay: start.allDay,
      memberIds: memberId ? [memberId] : [],
      location: v.location || '',
      notes: (v.description || '').slice(0, 300),
      repeat,
      ...(byDay ? { byDay } : {}),
      ...(until ? { until } : {}),
      ...(v.exdates?.length ? { exdates: [...new Set(v.exdates)] } : {}),
      ...(subId ? { subId, external: true } : {})
    };
    events.push(evt);
  });

  return { calendarName, events };
}

export function buildICSFromState(state, { includeDinners = true } = {}) {
  const escICS = (s) => String(s || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RHTHM Family Hub//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escICS(state?.settings?.familyName || 'RHTHM Family Calendar')}`
  ];

  const events = Array.isArray(state?.events) ? state.events : [];
  for (const ev of events) {
    if (!ev?.date || !ev?.title) continue;
    const ymd = String(ev.date).replace(/-/g, '');
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id || randomUUID()}@rhthm.local`);
    if (ev.allDay || !ev.startTime) {
      lines.push(`DTSTART;VALUE=DATE:${ymd}`);
      if (ev.endDate && ev.endDate >= ev.date) {
        lines.push(`DTEND;VALUE=DATE:${addDaysISO(ev.endDate, 1).replace(/-/g, '')}`);
      }
    } else {
      const st = String(ev.startTime).replace(':', '') + '00';
      lines.push(`DTSTART:${ymd}T${st}`);
      if (ev.endTime) {
        const endYmd = (ev.endDate || ev.date).replace(/-/g, '');
        lines.push(`DTEND:${endYmd}T${String(ev.endTime).replace(':', '')}00`);
      }
    }

    const rruleParts = [];
    if (ev.repeat === 'daily') rruleParts.push('FREQ=DAILY');
    else if (ev.repeat === 'weekly') rruleParts.push('FREQ=WEEKLY');
    else if (ev.repeat === 'biweekly') rruleParts.push('FREQ=WEEKLY;INTERVAL=2');
    else if (ev.repeat === 'monthly') rruleParts.push('FREQ=MONTHLY');
    if (rruleParts.length && Array.isArray(ev.byDay) && ev.byDay.length) {
      const codes = ev.byDay.map(n => DAY_CODES[n]).filter(Boolean);
      if (codes.length) rruleParts.push(`BYDAY=${codes.join(',')}`);
    }
    if (rruleParts.length && ev.until) {
      rruleParts.push(`UNTIL=${String(ev.until).replace(/-/g, '')}T235959Z`);
    }
    if (rruleParts.length) lines.push(`RRULE:${rruleParts.join(';')}`);

    lines.push(`SUMMARY:${escICS(ev.title)}`);
    if (ev.location) lines.push(`LOCATION:${escICS(ev.location)}`);
    if (ev.notes) lines.push(`DESCRIPTION:${escICS(ev.notes)}`);
    lines.push('END:VEVENT');
  }

  if (includeDinners && state?.mealPlans && typeof state.mealPlans === 'object') {
    const recipesById = new Map((state.recipes || []).map(r => [r.id, r]));
    for (const [key, plan] of Object.entries(state.mealPlans)) {
      if (!key.endsWith('_dinner') || !plan) continue;
      const dateIso = key.slice(0, -'_dinner'.length);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) continue;
      const rec = plan.recipeId ? recipesById.get(plan.recipeId) : null;
      const title = rec ? rec.title : plan.customTitle;
      if (!title) continue;
      const ymd = dateIso.replace(/-/g, '');
      const nextYmd = addDaysISO(dateIso, 1).replace(/-/g, '');
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:dinner-${dateIso}@rhthm.local`);
      lines.push(`DTSTART;VALUE=DATE:${ymd}`);
      lines.push(`DTEND;VALUE=DATE:${nextYmd}`);
      lines.push(`SUMMARY:${escICS('Dinner: ' + title)}`);
      lines.push('END:VEVENT');
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
