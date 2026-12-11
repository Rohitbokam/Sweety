import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReading, reportRanges, summarize, isoToday, validDate} from '../server/domain.js';

const date = '2026-12-09';
test('glucose must be a whole number from 40 through 600', () => {
  assert.equal(parseReading({date, slot:'lunch', value:'40'}, date).value, 40);
  assert.equal(parseReading({date, slot:'lunch', value:600}, date).value, 600);
  for (const value of [39,601,40.5,'4e2',[],{},true])
    assert.throws(() => parseReading({date, slot:'lunch', value}, date), /whole number/);
  assert.throws(() => parseReading({date, slot:'lunch', value:''}, date), /Please enter/);
  assert.throws(() => parseReading({date, slot:'toString', value:120}, date), /time slot/);
});
test('validates dates and uses the configured timezone', () => {
  assert.equal(validDate('2026-02-29'), false);
  assert.equal(validDate('2028-02-29'), true);
  assert.throws(() => parseReading({date:'2026-12-10', slot:'lunch', value:120}, date), /future/);
  assert.equal(isoToday('Asia/Kolkata', new Date('2026-12-08T19:00:00Z')), date);
});
test('reports cover the selected day, month to date, and previous month', () => {
  assert.deepEqual(reportRanges('2026-01-03'), {
    daily:['2026-01-03','2026-01-03'], monthToDate:['2026-01-01','2026-01-03'],
    previousMonth:['2025-12-01','2025-12-31'],
  });
  assert.deepEqual(reportRanges('2028-03-02').previousMonth, ['2028-02-01','2028-02-29']);
});
test('averages round to one decimal and empty reports have no numbers', () => {
  assert.deepEqual(summarize([100,112,130]), {count:3, highest:130, lowest:100, average:114});
  assert.equal(summarize([101,105,108]).average, 104.7);
  assert.deepEqual(summarize([]), {count:0, highest:null, lowest:null, average:null});
});
