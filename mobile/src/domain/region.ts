/** Regional alumni groups: does a group look like it's near the person, from the state or country in their profile? */
// Region names and abbreviations, so "Arizona" finds groups called "Phoenix, AZ" or "Arizona alumni".
const STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', DC: 'District of Columbia',
};
export function nearYou(region: string, g: { name: string; area: string }) {
  const r = region.trim().toLowerCase();
  if (!r) return false;
  const text = ` ${g.name} ${g.area} `.toLowerCase();
  const abbr = Object.keys(STATES).find((k) => STATES[k].toLowerCase() === r || k.toLowerCase() === r);
  return text.includes(r) || (!!abbr && (text.includes(STATES[abbr].toLowerCase()) || new RegExp(`[^a-z]${abbr.toLowerCase()}[^a-z]`).test(text)));
}

