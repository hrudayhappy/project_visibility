import { describe, expect, it } from 'vitest';
import { bins, bottom, cumulative, emailFor, looksLikeRoll, parseMark, oddMarks, quantile, ranked, repeatedLows, rollKey, stats, totalWeight, units, type Course, type Mark } from '@/lib/engine';
import { databaseUrl } from '@/server/database-url.mjs';

export function course(over: Partial<Course> = {}): Course {
  const students = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, sectionId: i < 2 ? 'D' : 'E', roll: `PGP/90/00${i + 1}`, name: `Student ${id.toUpperCase()}`, email: `pgp9000${i + 1}@example.edu` }));
  return { id: 'x', name: 'Test course', batch: '', academicYear: '', term: '', rev: 1, closed: false,
    sections: [{ id: 'D', name: 'D' }, { id: 'E', name: 'E' }], students, exams: [], groups: [], marks: {}, ...over };
}
const quiz = (id: string, weight = 10, groupId: string | null = null, max = 20) => ({ id, name: id, max, weight, groupId });
const row = (a: Mark, b: Mark, c: Mark, d: Mark) => ({ a, b, c, d });

describe('reading a mark', () => {
  it('takes numbers, absent and excused', () => {
    expect(parseMark(' 13.875 ', 15)).toEqual({ mark: 13.875 });
    expect(parseMark('abs').mark).toBe('AB'); expect(parseMark('AB').mark).toBe('AB'); expect(parseMark('Excused').mark).toBe('EX');
    expect(parseMark('').mark).toBeNull(); expect(parseMark('0').mark).toBe(0);
  });
  it.each(['-1', '16', '1O', '12,5', '85%', 'A', '-', 'NA', '1e1', '12 5', 'Infinity', 'NaN', '#REF!'])('refuses %s', v => {
    const r = parseMark(v, 15); expect(r.mark).toBeNull(); expect(r.error).toBeTruthy();
  });
});

describe('statistics', () => {
  it('matches Excel: AVERAGE, MEDIAN, STDEV.P', () => {
    const s = stats([2, 4, 4, 4, 5, 5, 7, 9, 'AB', 'EX', null])!;
    expect(s).toEqual({ n: 8, mean: 5, median: 4.5, sd: 2, min: 2, max: 9 });
    expect(stats(['AB', null])).toBeNull();
  });
  it('gives percentiles the way Excel does', () => {
    expect([.1, .25, .5, .75, .9].map(q => quantile([1, 2, 3, 4, 5], q))).toEqual([1.4, 2, 3, 4, 4.6]); expect(quantile([7], .9)).toBe(7);
  });
  it('can leave out the empty range below the lowest mark, without losing anyone', () => {
    const b = bins([22, 25, 31, 38, 40], 40, 14, true); expect(b.from).toBeGreaterThan(0); expect(b.from).toBeLessThan(22); expect(b.counts.reduce((x, y) => x + y, 0)).toBe(5); expect(b.from + b.step * b.counts.length).toBeGreaterThanOrEqual(40);
    expect(bins([22, 25], 40).from).toBe(0);
  });
  it('points at a mark that looks like a slip, and leaves an ordinary class alone', () => {
    const ids = Array.from({ length: 24 }, (_, i) => `s${i}`), marks = Object.fromEntries(ids.map((id, i) => [id, 10 + (i * 7 % 11) / 2])), exams = [quiz('q')];
    expect(oddMarks({ exams, marks: { q: marks } })).toEqual([]);
    expect(oddMarks({ exams, marks: { q: { ...marks, s3: 1.15, s4: 'AB' } } })).toMatchObject([{ examId: 'q', studentId: 's3', mark: 1.15 }]);
    expect(oddMarks({ exams, marks: { q: { s1: 1, s2: 19 } } })).toEqual([]);
  });
  it('puts every mark in one bar, and full marks in the last', () => {
    const b = bins([0, 4.99, 5, 30, 'AB'], 30);
    expect(b.counts.reduce((x, y) => x + y)).toBe(4); expect(b.counts.at(-1)).toBe(1);
    const small = bins([0.3, 0.7], 1); expect(small.at(0.3)).toBe(3); expect(small.at(0.7)).toBe(7);
  });
  it('shares ranks and includes ties at the cut-off', () => {
    const e = [10, 9, 9, 3, 3].map((value, i) => ({ id: String(i), value }));
    expect(ranked(e).map(r => r.rank)).toEqual([1, 2, 2, 4, 4]);
    expect([...bottom(e, 10)].sort()).toEqual(['3', '4']);
    expect(bottom([], 10).size).toBe(0);
  });
});

describe('cumulative', () => {
  it('scales each exam to its weightage and leaves unfinished exams out', () => {
    const c = course({ exams: [quiz('Q1'), quiz('Mid', 30, null, 60), quiz('End', 60)], marks: { Q1: row(20, 10, 5, 0), Mid: { a: 60, b: 30, c: 15 } } });
    const r = cumulative(c);
    expect(r.included.map(e => e.id)).toEqual(['Q1']); expect(r.waiting).toMatchObject([{ missing: 1 }]); expect(r.covered).toBe(10); expect(r.left).toEqual(['Mid', 'End']);
    expect(['a', 'b', 'c', 'd'].map(s => r.by.get(s)!.score)).toEqual([10, 5, 2.5, 0]);
    c.marks.Mid.d = 0;
    expect(cumulative(c).by.get('a')).toMatchObject({ earned: 40, outOf: 40, score: 40 });
  });
  it('counts an absence as no marks and leaves an excused exam out', () => {
    const c = course({ exams: [quiz('Q1'), quiz('Mid', 30)], marks: { Q1: row(10, 10, 10, 10), Mid: row(20, 'AB', 'EX', 10) } });
    const r = cumulative(c);
    expect(r.by.get('b')).toMatchObject({ earned: 5, outOf: 40, score: 5, absent: ['Mid'] });
    expect(r.by.get('c')).toMatchObject({ earned: 5, outOf: 10, score: 20, excused: ['Mid'] });
  });
  it('picks the best n for each student, and lets an absence be the dropped one', () => {
    const c = course({ groups: [{ id: 'g', name: 'Quizzes', best: 2 }], exams: [quiz('Q1', 10, 'g'), quiz('Q2', 10, 'g', 10), quiz('Q3', 10, 'g')], marks: { Q1: row(20, 'AB', 'AB', 'EX'), Q2: row(1, 10, 'AB', 10), Q3: row(10, 10, 10, 10) } });
    const r = cumulative(c);
    expect(totalWeight(c)).toBe(20); expect(units(c)).toHaveLength(1); expect(r.covered).toBe(20); expect(r.left).toEqual([]);
    expect(r.by.get('a')).toMatchObject({ earned: 15, outOf: 20 }); expect(r.by.get('a')!.parts.map(p => p.points)).toEqual([10, null, 5]);
    expect(r.by.get('b')).toMatchObject({ earned: 15, outOf: 20, absent: [] });
    expect(r.by.get('c')).toMatchObject({ earned: 5, outOf: 20 }); expect(r.by.get('c')!.absent).toHaveLength(1);
    expect(r.by.get('d')).toMatchObject({ earned: 15, outOf: 20, excused: ['Q1'] });
  });
  it('uses fewer slots while fewer exams of a group have been held', () => {
    const c = course({ groups: [{ id: 'g', name: 'Quizzes', best: 2 }], exams: [quiz('Q1', 10, 'g'), quiz('Q2', 10, 'g'), quiz('Q3', 10, 'g')], marks: { Q1: row(20, 10, 'AB', 'EX') } });
    const r = cumulative(c);
    expect(r.covered).toBe(10); expect(r.left).toEqual(['Quizzes']); expect(r.by.get('c')!.score).toBe(0); expect(r.by.get('d')!.score).toBeNull();
  });
  it('names students who are low again and again', () => {
    const c = course({ exams: [quiz('Q1'), quiz('Q2')], marks: { Q1: row(1, 10, 10, 10), Q2: row(2, 10, 'AB', 10) } });
    const lows = repeatedLows(c, null, 10);
    expect(lows.get('a')).toEqual(['Q1', 'Q2']); expect(lows.get('c')).toEqual(['Q2']); expect(lows.has('b')).toBe(false);
  });
});

describe('roll numbers', () => {
  it('works out IIML addresses', () => {
    expect(emailFor('PGP/92/276', 'iiml.ac.in')).toBe('pgp92276@iiml.ac.in');
    expect(emailFor('PhD-97017', 'iiml.ac.in')).toBe('phd97017@iiml.ac.in');
    expect(emailFor('ABM/93/025', 'iiml.ac.in')).toBe('abm93025@iiml.ac.in');
    expect(emailFor('PGP/91/129R', 'iiml.ac.in')).toBe('pgp91129@iiml.ac.in');
  });
  it('treats every spelling of a roll number as one', () => {
    expect(new Set(['PGP/92/276', 'pgp-92-276', ' PGP 92 276', 'PGP92276'].map(rollKey)).size).toBe(1);
    expect(['PGP/92/276', 'PhD-97017', 'PGP/91/129R'].every(looksLikeRoll)).toBe(true);
    expect(['13.5', 'A NAME', '92276', ''].some(looksLikeRoll)).toBe(false);
  });
});

describe('the database address', () => {
  const given = 'postgresql://postgres.abc:[YOUR-DATABASE-PASSWORD]@pooler.example.com:6543/postgres';
  it('takes a password with awkward characters as it is', () => {
    const url = new URL(databaseUrl(given, 'a@b:c/d#e?f%g ')!);
    expect([url.hostname, url.port, url.username, decodeURIComponent(url.password)]).toEqual(['pooler.example.com', '6543', 'postgres.abc', 'a@b:c/d#e?f%g']);
  });
  it('counts as missing until the password is there', () => { expect(databaseUrl(given, '')).toBeUndefined(); expect(databaseUrl('postgres://u:p@localhost/x', undefined)).toBe('postgres://u:p@localhost/x'); });
});
