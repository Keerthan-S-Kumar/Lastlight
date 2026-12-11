// Reviewed city notices. The end is exclusive and follows Bengaluru civil time.
export const roadNotices = [{
  id: 'blr-jaatre-2026', title: 'Bengaluru Jaatre · Kamaraj Road',
  description: 'Police announced vehicle entry and parking restrictions on Kamaraj Road between Cubbon Road and the Cauvery Emporium junction.',
  dates: '3–13 Dec 2026 · Bengaluru time',
  start: Date.parse('2026-12-03T05:00:00+05:30'), end: Date.parse('2026-12-14T00:00:00+05:30'),
  center: [77.6079,12.9771], radiusKm: .75,
  source: 'https://x.com/blrcitytraffic/status/2128550109202038806'
}];

export function activeRoadNotices(when) {
  return roadNotices.filter(event => event.start <= when && when < event.end);
}

// A local tangent plane is sufficient for a short search radius inside one city.
// Use each segment so an advisory between two widely spaced stops is discoverable.
function distanceToPath(center, path) {
  const east = 111.32 * Math.cos(center[1] * Math.PI / 180);
  const offset = p => [(p[0] - center[0]) * east, (p[1] - center[1]) * 110.57];
  let closest = Infinity, previous;
  for (const p of path) {
    const b = offset(p), a = previous || b;
    const dx = b[0] - a[0], dy = b[1] - a[1], length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, -(a[0]*dx + a[1]*dy) / length)) : 0;
    closest = Math.min(closest, Math.hypot(a[0] + t*dx, a[1] + t*dy));
    previous = b;
  }
  return closest;
}
export function nearbyRoadNotices(paths, fromTime, toTime) {
  return roadNotices.filter(event => event.start <= toTime && fromTime < event.end &&
    paths.some(path => distanceToPath(event.center,path) <= event.radiusKm));
}
export function trafficUrls(lat,lon,zoom=13) {
  const position = {lat:String(lat),lon:String(lon),zoom:String(Math.max(3,Math.min(17,Math.round(zoom))))};
  const embed = new URL('https://embed.waze.com/iframe');
  embed.search = new URLSearchParams(position);
  const full = new URL('https://www.waze.com/live-map/');
  full.search = new URLSearchParams({latlng:lat+','+lon,zoom:position.zoom});
  return {embed:embed.href,full:full.href};
}
