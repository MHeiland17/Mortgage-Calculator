// Fetches the latest RBA cash rate decision and writes it to rba.json for the calculator page.
// The RBA's website doesn't let other sites read its data from a browser, so the daily
// "Update RBA cash rate" GitHub workflow runs this and commits rba.json when a new decision appears.
// The cash rate page lists one row per decision (including "no change" ones), so rba.json only
// changes when there has been a decision: about eight commits a year.
//
// Usage: node scripts/update-rba-rate.mjs   (prints "changed" or "unchanged")

import { readFile, writeFile } from 'node:fs/promises';

const SOURCE = 'https://www.rba.gov.au/statistics/cash-rate/';
const OUTPUT = new URL('../rba.json', import.meta.url);
const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };

const text = (html) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();

// "4 Nov 2026" -> "2026-11-04"
function isoDate(value) {
    const match = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/.exec(value);
    if (!match || !MONTHS[match[2]]) throw new Error(`Unexpected date "${value}"`);
    return `${match[3]}-${String(MONTHS[match[2]]).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
}

const response = await fetch(SOURCE, { headers: { 'User-Agent': 'Mozilla/5.0 (NSW mortgage calculator; daily cash rate check)' } });
if (!response.ok) throw new Error(`RBA cash rate page returned ${response.status}`);
const html = await response.text();

// Newest decision: the first row of the cash rate table (Effective Date | Change | Cash rate target)
const table = html.slice(html.indexOf('id="datatable"'));
const row = /<tbody[^>]*>[\s\S]*?<tr[^>]*>([\s\S]*?)<\/tr>/.exec(table);
if (!row) throw new Error('Cash rate table not found on the RBA page');
const cells = [...row[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(cell => text(cell[1]));

const latest = {
    rate: Number(cells[2]),
    change: Number(cells[1].replace('+', '')),
    effective: isoDate(cells[0])
};
if (!Number.isFinite(latest.rate) || latest.rate < 0 || latest.rate > 25 || !Number.isFinite(latest.change)) {
    throw new Error(`Unexpected cash rate row: ${JSON.stringify(cells)}`);
}
// asAt is the decision itself, so the page knows no decision has been missed up to that date
const data = { ...latest, asAt: latest.effective, source: SOURCE };

let previous = null;
try { previous = JSON.parse(await readFile(OUTPUT, 'utf8')); } catch { /* first run */ }
const same = previous && ['rate', 'change', 'effective'].every(key => previous[key] === data[key]);
if (!same) await writeFile(OUTPUT, JSON.stringify(data, null, 2) + '\n');
console.log(same ? 'unchanged' : 'changed', JSON.stringify(data));
