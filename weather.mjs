import net from 'node:net';

export const US_STATE_ABBR = {
  'Alabama': 'AL', 'Alaska': 'AK', 'Arizona': 'AZ', 'Arkansas': 'AR',
  'California': 'CA', 'Colorado': 'CO', 'Connecticut': 'CT', 'Delaware': 'DE',
  'District of Columbia': 'DC', 'Florida': 'FL', 'Georgia': 'GA', 'Hawaii': 'HI',
  'Idaho': 'ID', 'Illinois': 'IL', 'Indiana': 'IN', 'Iowa': 'IA',
  'Kansas': 'KS', 'Kentucky': 'KY', 'Louisiana': 'LA', 'Maine': 'ME',
  'Maryland': 'MD', 'Massachusetts': 'MA', 'Michigan': 'MI', 'Minnesota': 'MN',
  'Mississippi': 'MS', 'Missouri': 'MO', 'Montana': 'MT', 'Nebraska': 'NE',
  'Nevada': 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM',
  'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND', 'Ohio': 'OH',
  'Oklahoma': 'OK', 'Oregon': 'OR', 'Pennsylvania': 'PA', 'Rhode Island': 'RI',
  'South Carolina': 'SC', 'South Dakota': 'SD', 'Tennessee': 'TN', 'Texas': 'TX',
  'Utah': 'UT', 'Vermont': 'VT', 'Virginia': 'VA', 'Washington': 'WA',
  'West Virginia': 'WV', 'Wisconsin': 'WI', 'Wyoming': 'WY'
};

export function describeWeatherCode(code, isDay = 1) {
  const c = Number(code);
  const day = isDay !== 0 && isDay !== false;
  if (c === 0) return { label: day ? 'Sunny' : 'Clear', icon: day ? 'sun' : 'moon' };
  if (c === 1) return { label: day ? 'Mostly Sunny' : 'Mostly Clear', icon: day ? 'sun' : 'moon' };
  if (c === 2) return { label: 'Partly Cloudy', icon: 'cloudSun' };
  if (c === 3) return { label: 'Overcast', icon: 'cloud' };
  if (c === 45 || c === 48) return { label: 'Foggy', icon: 'cloudFog' };
  if ([51, 53, 55, 56, 57].includes(c)) return { label: 'Drizzle', icon: 'cloudRain' };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(c)) return { label: 'Rain', icon: 'cloudRain' };
  if ([71, 73, 75, 77, 85, 86].includes(c)) return { label: 'Snow', icon: 'cloudSnow' };
  if ([95, 96, 99].includes(c)) return { label: 'Thunderstorm', icon: 'cloudLightning' };
  return { label: 'Clear', icon: day ? 'sun' : 'moon' };
}

export function formatLocationName({ city, region, regionCode, countryCode } = {}) {
  const c = String(city || '').trim();
  const reg = String(region || '').trim();
  const rc = String(regionCode || '').trim().toUpperCase();
  const cc = String(countryCode || '').trim().toUpperCase();
  if (!c) {
    if (reg && cc) return `${reg}, ${cc}`;
    return reg || cc || '';
  }
  if (cc === 'US') {
    const abbr = rc || US_STATE_ABBR[reg] || reg;
    return abbr ? `${c}, ${abbr}` : c;
  }
  if (rc && rc !== c.toUpperCase()) return `${c}, ${rc}`;
  if (cc) return `${c}, ${cc}`;
  if (reg && reg !== c) return `${c}, ${reg}`;
  return c;
}

export function formatWeatherSummary(weather) {
  if (!weather || typeof weather.temp !== 'number' || !Number.isFinite(weather.temp)) {
    return 'Home';
  }
  const unit = weather.unitSymbol || (weather.units === 'celsius' ? '°C' : '°F');
  const cond = weather.condition || 'Clear';
  return `${Math.round(weather.temp)}${unit} · ${cond}`;
}

function isPrivateOrReservedIP(ip) {
  if (!ip) return true;
  const clean = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === '::' || low === '::1') return true;
    if (low.startsWith('fc') || low.startsWith('fd')) return true;
    if (low.startsWith('fe80:') || low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb')) return true;
    if (low.startsWith('ff')) return true;
    return false;
  }
  return true;
}

export function extractClientIP(req) {
  if (!req) return null;
  const candidates = [];
  const xff = req.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    for (const part of xff.split(',')) {
      const s = part.trim();
      if (s) candidates.push(s);
    }
  }
  const xri = req.headers?.['x-real-ip'];
  if (typeof xri === 'string' && xri.trim()) candidates.push(xri.trim());
  const remote = req.socket?.remoteAddress;
  if (typeof remote === 'string' && remote.trim()) candidates.push(remote.trim());

  for (const raw of candidates) {
    const clean = raw.replace(/^::ffff:/i, '').trim();
    if (net.isIP(clean) && !isPrivateOrReservedIP(clean)) {
      return clean;
    }
  }
  return null;
}

export function createWeatherClient({ fetchImpl = fetch } = {}) {
  async function fetchJson(url, headers = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetchImpl(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'RHTHM-Weather/1.0',
          'Accept': 'application/json',
          ...headers
        }
      });
      if (!res.ok) {
        throw Object.assign(new Error(`Weather upstream returned HTTP ${res.status}`), { statusCode: 502 });
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function detectLocationByIP(clientIp, { allowSelfLookup = false } = {}) {
    if (!clientIp && !allowSelfLookup) return null;

    // 1. Primary: ipwho.is
    try {
      const ipPath = clientIp ? encodeURIComponent(clientIp) : '';
      const data = await fetchJson(`https://ipwho.is/${ipPath}`);
      const lat = Number(data?.latitude);
      const lon = Number(data?.longitude);
      if (data && data.success !== false && Number.isFinite(lat) && Number.isFinite(lon)) {
        const locationName = formatLocationName({
          city: data.city,
          region: data.region,
          regionCode: data.region_code,
          countryCode: data.country_code
        });
        return {
          lat,
          lon,
          locationName: locationName || `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`,
          timezone: data.timezone?.id || ''
        };
      }
    } catch {}

    // 2. Fallback: GeoJS
    try {
      const geoUrl = clientIp
        ? `https://get.geojs.io/v1/ip/geo/${encodeURIComponent(clientIp)}.json`
        : 'https://get.geojs.io/v1/ip/geo.json';
      const data = await fetchJson(geoUrl);
      const lat = Number(data?.latitude);
      const lon = Number(data?.longitude);
      if (data && Number.isFinite(lat) && Number.isFinite(lon)) {
        const locationName = formatLocationName({
          city: data.city,
          region: data.region,
          countryCode: data.country_code
        });
        return {
          lat,
          lon,
          locationName: locationName || `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`,
          timezone: data.timezone || ''
        };
      }
    } catch {}

    return null;
  }

  async function reverseGeocode(lat, lon) {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=10`;
      const data = await fetchJson(url, { 'Accept-Language': 'en' });
      const addr = data?.address || {};
      const city = addr.city || addr.town || addr.village || addr.municipality || addr.hamlet || addr.suburb || addr.county || data?.name || '';
      const formatted = formatLocationName({
        city,
        region: addr.state || '',
        countryCode: (addr.country_code || '').toUpperCase()
      });
      return formatted || null;
    } catch {
      return null;
    }
  }

  async function searchLocations(query) {
    const q = String(query || '').trim();
    if (q.length < 2) {
      throw Object.assign(new Error('Search query must be at least 2 characters'), { statusCode: 400 });
    }
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
    const data = await fetchJson(url);
    const list = Array.isArray(data?.results) ? data.results : [];
    return list.map(r => ({
      name: String(r.name || ''),
      displayName: formatLocationName({
        city: r.name,
        region: r.admin1,
        countryCode: r.country_code
      }),
      lat: Number(r.latitude),
      lon: Number(r.longitude),
      timezone: r.timezone || '',
      countryCode: r.country_code || '',
      admin1: r.admin1 || ''
    }));
  }

  async function fetchForecast({ lat, lon, units = 'fahrenheit', locationName = '', source = 'refresh' }) {
    const numLat = Number(lat);
    const numLon = Number(lon);
    if (!Number.isFinite(numLat) || numLat < -90 || numLat > 90 || !Number.isFinite(numLon) || numLon < -180 || numLon > 180) {
      throw Object.assign(new Error('Valid latitude and longitude are required'), { statusCode: 400 });
    }

    const resolvedUnits = units === 'celsius' ? 'celsius' : 'fahrenheit';
    const windUnit = resolvedUnits === 'celsius' ? 'kmh' : 'mph';
    const unitSymbol = resolvedUnits === 'celsius' ? '°C' : '°F';

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(numLat)}&longitude=${encodeURIComponent(numLon)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=${resolvedUnits}&wind_speed_unit=${windUnit}&timezone=auto&forecast_days=7`;
    const data = await fetchJson(url);

    const cur = data?.current || {};
    const dailyRaw = data?.daily || {};
    const times = Array.isArray(dailyRaw.time) ? dailyRaw.time : [];
    const daily = times.slice(0, 7).map((date, idx) => {
      const code = Number(dailyRaw.weather_code?.[idx] ?? 0);
      const desc = describeWeatherCode(code, 1);
      return {
        date: String(date),
        code,
        condition: desc.label,
        icon: desc.icon,
        high: Math.round(Number(dailyRaw.temperature_2m_max?.[idx] ?? cur.temperature_2m ?? 0)),
        low: Math.round(Number(dailyRaw.temperature_2m_min?.[idx] ?? cur.temperature_2m ?? 0)),
        precipChance: Math.round(Number(dailyRaw.precipitation_probability_max?.[idx] ?? 0))
      };
    });

    const curCode = Number(cur.weather_code ?? daily[0]?.code ?? 0);
    const isDay = cur.is_day === 0 ? 0 : 1;
    const curDesc = describeWeatherCode(curCode, isDay);
    const timezone = data?.timezone || 'America/Los_Angeles';
    const syncedAt = new Date().toISOString();
    let syncedDisplay = '';
    try {
      syncedDisplay = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hour: 'numeric',
        minute: '2-digit'
      }).format(new Date());
    } catch {
      syncedDisplay = new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit'
      }).format(new Date());
    }

    const temp = Math.round(Number(cur.temperature_2m ?? 0));
    const feelsLike = Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 0));
    const humidity = Math.round(Number(cur.relative_humidity_2m ?? 0));
    const windSpeed = Math.round(Number(cur.wind_speed_10m ?? 0));
    const todayDaily = daily[0] || {};
    const resolvedLocation = String(locationName || '').trim() || `${numLat.toFixed(2)}°, ${numLon.toFixed(2)}°`;

    return {
      mode: 'live',
      units: resolvedUnits,
      unitSymbol,
      windUnit,
      lat: numLat,
      lon: numLon,
      locationName: resolvedLocation,
      timezone,
      temp,
      feelsLike,
      humidity,
      windSpeed,
      code: curCode,
      isDay,
      condition: curDesc.label,
      icon: curDesc.icon,
      high: typeof todayDaily.high === 'number' ? todayDaily.high : temp,
      low: typeof todayDaily.low === 'number' ? todayDaily.low : temp,
      precipChance: typeof todayDaily.precipChance === 'number' ? todayDaily.precipChance : 0,
      daily,
      syncedAt,
      syncedDisplay,
      source: source || 'refresh'
    };
  }

  return {
    detectLocationByIP,
    reverseGeocode,
    searchLocations,
    fetchForecast
  };
}
